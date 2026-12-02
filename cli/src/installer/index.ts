import _ from 'lodash';
import fs from 'fs-extra';
import path from 'path';
import { spawn } from 'child_process';
import moment from 'moment-timezone';
import { CliError } from '../cli/error.js';
import { Logger } from 'nstarter-core';

import { ProjectModuleGroup } from './module.group.js';
import { ProjectModule } from './module.conf.js';
import { ProjectInitiator } from './initiator.js';
import { loadTemplateYaml } from './yaml.js';
import type { IModuleConf, IModuleGroupType, IProjectConf } from './types.js';
import type { IDeployConf } from '../cli/index.js';
import { formatStdOutput } from '../utils.js';
import { getTemplatePath } from '../repository.js';

export * from './types.js';
/**
 * 目标工程安装器
 */
export class ProjectInstaller {
    private readonly _projectSrc: string;
    private readonly _options: IProjectConf;
    private _moduleGroups: ProjectModuleGroup[] = [];
    private _moduleGroupMap: Record<string, ProjectModuleGroup> = Object.create(null);
    private _moduleMap: Record<string, ProjectModule> = Object.create(null);

    /**
     * @param repoTag - 仓库标签
     * @param tplTag - 模板标签
     * @constructor
     */
    constructor(repoTag: string, tplTag: string) {
        const src = getTemplatePath(repoTag, tplTag);
        this._projectSrc = path.join(src, './');
        const moduleConf = path.join(src, './.ns_template/module.conf.yml');
        const definition = loadTemplateYaml(fs.readFileSync(moduleConf, 'utf-8'));
        this._options = (definition ?? {}) as IProjectConf;
        this._loadModuleGroups();
        this._loadModules();
        this._dependenciesOf(Object.keys(this._moduleMap));
    }

    /**
     * 加载模板工程模块分组定义
     * @private
     */
    private _loadModuleGroups() {
        const o = this._options;
        const moduleGroups = _.concat(o.module_types ?? [], {
            name: 'default',
            label: 'Default Modules'
        });
        _.forEach(moduleGroups, (groupConf: IModuleGroupType) => {
            const group = new ProjectModuleGroup(groupConf);
            if (group.isValid) {
                if (this._moduleGroupMap[group.name]) {
                    Logger.warn(`Module group "${ group.name }" already loaded.`);
                    return;
                }
                this._moduleGroups.push(group);
                this._moduleGroupMap[group.name] = group;
            }
        });
    }

    /**
     * 加载模板工程模块定义
     * @private
     */
    private _loadModules() {
        const o = this._options;
        _.forEach(o.modules, (moduleConf: IModuleConf) => {
            const module = new ProjectModule(moduleConf);
            if (!module.isValid) {
                throw new CliError('INVALID_TEMPLATE', 'Module name is required.');
            }
            if (this._moduleMap[module.name]) {
                throw new CliError('INVALID_TEMPLATE', `Duplicate module: ${ module.name }`);
            }
            this._moduleMap[module.name] = module;
            const group = this._moduleGroupMap[module.type] ?? this._moduleGroupMap['default'];
            group.addModule(module);
        });
    }

    /**
     * 获取模块分组
     */
    public get moduleGroups() {
        return this._moduleGroups;
    }

    /**
     * 返回模板中所有模块，供资源查询和模块选择使用
     */
    public get modules() {
        return Object.values(this._moduleMap);
    }

    /**
     * 返回当前模板部署时排除的文件规则，供追加组件时筛选同一批模板文件
     */
    public get ignoredFiles(): string[] {
        return this._options.ignore_files ?? [];
    }

    /**
     * 返回模板默认启用的模块名
     */
    public get defaultModules() {
        return this.modules.filter((module) => module.default).map((module) => module.name);
    }

    /**
     * 遍历指定模块的传递依赖，遇到未定义的依赖或循环时报告模板错误
     * @param names - 依赖遍历的起始模块集合
     */
    private _dependenciesOf(names: string[]) {
        const required = new Set<string>();
        const visiting = new Set<string>();
        /**
         * 按依赖顺序访问模块，记录当前路径以识别循环
         * @param name - 当前访问的模块名
         */
        const visit = (name: string) => {
            if (visiting.has(name)) {
                throw new CliError('INVALID_TEMPLATE', `Circular module dependency: ${ [...visiting, name].join(' -> ') }`);
            }
            if (required.has(name)) {
                return;
            }
            const module = this._moduleMap[name];
            if (!module) {
                throw new CliError('INVALID_TEMPLATE', `Undefined module dependency: ${ name }`);
            }
            visiting.add(name);
            module.dependencies.forEach(visit);
            visiting.delete(name);
            required.add(name);
        };
        names.forEach(visit);
        return required;
    }

    /**
     * 校验用户选择并去重，缺少依赖时一次返回所有需要补选的模块
     * @param names - 调用方明确选择的完整模块集合，空数组表示无选装模块
     */
    public selectModules(names: string[]) {
        const selected = new Set(names);
        const unknown = [...selected].filter((name) => !this._moduleMap[name]);
        if (unknown.length) {
            throw new CliError('UNKNOWN_MODULE', `Unknown modules: ${ unknown.join(', ') }`, {
                unknownModules: unknown
            });
        }
        const missing = [...this._dependenciesOf(names)].filter((name) => !selected.has(name));
        if (missing.length) {
            throw new CliError('MISSING_MODULES', `Missing module dependencies: ${ missing.join(', ') }`, {
                missingModules: missing
            });
        }
        return [...selected];
    }

    /**
     * 初始化目标工程
     * @param options
     */
    public async initializeProject(options: IDeployConf) {
        const selected = new Set(options.modules);
        const ignoredModules: ProjectModule[] = [],
            selectedModules: ProjectModule[] = [];
        _.forEach(this._moduleMap, (module, name) => {
            if (!selected.has(name)) {
                ignoredModules.push(module);
            } else {
                selectedModules.push(module);
            }
        });
        const initiator = new ProjectInitiator({
            source: this._projectSrc,
            target: options.workdir,
            params: {
                APP_NAME: options.name,
                YEAR: moment().year()
            },
            selectedModules,
            ignoredModules,
            ignoredFiles: this._options.ignore_files
        });
        await initiator.deploy();
    }

    /**
     * 在已生成的工程内运行 npm install，并传播启动及执行错误
     * @param options - 已确认的部署配置，workdir 指定 npm 子进程的工作目录
     */
    public async npmInitialize(options: IDeployConf): Promise<void> {
        Logger.info('run npm install');
        const windows = process.platform === 'win32';
        const child = spawn(windows ? 'npm.cmd' : 'npm', ['install'], {
            cwd: options.workdir,
            stdio: [
                'ignore',
                'pipe',
                'pipe'
            ],
            shell: windows
        });
        child.stdout.on('data', (data) => Logger.debug(formatStdOutput(data)));
        child.stderr.on('data', (data) => Logger.warn(formatStdOutput(data)));
        await new Promise<void>((resolve, reject) => {
            child.once('error', reject);
            child.once('close', (code) => {
                if (code === 0) {
                    resolve();
                } else {
                    reject(new Error(`npm install exited with code ${ code }`));
                }
            });
        });
    }
}
