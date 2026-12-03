import type { IModuleConf } from './types.js';

export class ProjectModule implements IModuleConf {
    public readonly isValid: boolean;

    public readonly name: string;
    public readonly label: string;
    public readonly type: string;
    public readonly default: boolean;
    public readonly files: string[];
    public readonly config: string[];
    public readonly packages: string[];
    public readonly scripts: string[];
    public readonly dependencies: string[];

    /**
     * 从模板声明中读取选装模块及其部署资源
     * @param conf - module.conf.yml 中的一条模块定义
     */
    constructor (conf: IModuleConf) {
        if (typeof conf?.name !== 'string' || !conf.name.trim()) {
            this.isValid = false;
            return;
        }
        this.name = conf.name;
        this.label = conf.label || conf.name;
        this.type = conf.type || 'default';
        this.default = conf.default === true;
        this.files = conf.files || [];
        this.config = conf.config || [];
        this.packages = conf.packages || [];
        this.scripts = conf.scripts || [];
        this.dependencies = conf.dependencies || [];
        this.isValid = true;
    }
}
