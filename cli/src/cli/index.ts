import { readFile } from 'node:fs/promises';
import type { Options } from 'yargs';
import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';
import { CliError } from './error.js';
import { writeJsonResult, writeTemplateText, writeTextResult } from './output.js';
import { pkg } from '../pkg.js';
import { getTemplates } from '../actions/actions.get.js';
import { addModules } from '../actions/actions.add.js';
import { upgradeSummary, UPGRADE_REPORT_VERSION } from '../actions/upgrade/index.js';

import { config } from '../config.js';
import {
    ALL_REPO_TAG,
    CLI_NAME
} from '../constants.js';
import { RepoActions, ProjectActions, UpgradeActions } from '../actions/index.js';
import { initLogger } from '../logger.js';

export * from './types.js';

const formatOption = {
    describe: 'Result format.',
    choices: [
        'text',
        'json'
    ],
    default: 'text'
} as const satisfies Options;

const selectionOptions = {
    module: {
        describe: 'Select a module by name (repeatable).',
        type: 'string',
        array: true,
        nargs: 1,
        conflicts: 'no-modules'
    },
    'no-modules': {
        describe: 'Select no optional modules.',
        type: 'boolean'
    },
    format: formatOption
} as const satisfies Record<string, Options>;

/**
 * 命令执行入口
 */
export const runCli = async () => {
    const args = hideBin(process.argv);
    if (args.includes('-y') || args.includes('--yes')) {
        throw new CliError('REMOVED_OPTION', 'Use --non-interactive and select --install or --no-install.');
    }
    if (args[0] === 'list' || args[0] === 'ls') {
        throw new CliError('REMOVED_COMMAND', 'Use nstarter get templates instead of list or ls.');
    }
    const parser = yargs(args)
        .parserConfiguration({
            'boolean-negation': false,
            'greedy-arrays': false,
            'parse-positional-numbers': false
        })
        .strict()
        .exitProcess(false)
        .fail((message, error) => {
            // 解析错误有独立提示，命令执行异常保留原有错误码和上下文
            if (error && (!message || error instanceof CliError)) {
                throw error;
            }
            throw new CliError('INVALID_ARGUMENT', message);
        })
        .middleware((argv) => {
            const command = argv._[0];
            const logToFile = [
                'config',
                'update',
                'up',
                'clean',
                'remove',
                'rm'
            ].includes(String(command));
            initLogger(!!argv.verbose, logToFile);
        })
        // 根据模板初始化目标工程
        .command(
            [
                'deploy [target]',
                '$0'
            ],
            'CLI tools to deploy TypeScript project.',
            (yargs) => yargs
                .positional('target', {
                    describe: 'Target project deploy path.',
                    type: 'string'
                })
                .options({
                    name: {
                        alias: 'n',
                        requiresArg: true,
                        describe: 'Project name.',
                        type: 'string'
                    },
                    repo: {
                        alias: 'r',
                        requiresArg: true,
                        describe: 'Template repository to use.',
                        type: 'string'
                    },
                    template: {
                        alias: 't',
                        requiresArg: true,
                        describe: 'Template to use.',
                        type: 'string'
                    },
                    'non-interactive': {
                        describe: 'Use explicit inputs and template defaults without prompting.',
                        type: 'boolean'
                    },
                    install: {
                        describe: 'Run npm install after deployment.',
                        type: 'boolean',
                        conflicts: 'no-install'
                    },
                    'no-install': {
                        describe: 'Skip npm install.',
                        type: 'boolean'
                    },
                    ...selectionOptions
                }),
            async (argv) => {
                const result = await ProjectActions.deployProject(argv);
                if (argv.format === 'json') {
                    writeJsonResult(result);
                } else if (result.status === 'cancelled') {
                    writeTextResult('Deployment cancelled.');
                } else {
                    writeTextResult(`Deployed to ${ result.target }. Git: ${ result.git }. npm install: ${ result.install }.`);
                }
            })
        // 列出可向已有工程追加的资源
        .command('add', 'Add resources to an existing project.', (builder) => builder
            // 从缓存模板追加模块文件并报告接入位置
            .command([
                'module [names..]',
                'modules'
            ], 'Add module files to an existing project.', (command) => command
                .positional('names', {
                    describe: 'Module names to add.',
                    type: 'string',
                    array: true
                })
                .options({
                    target: {
                        describe: 'Existing project directory.',
                        type: 'string',
                        requiresArg: true,
                        default: '.'
                    },
                    repo: {
                        alias: 'r',
                        describe: 'Cached template repository.',
                        type: 'string',
                        requiresArg: true
                    },
                    template: {
                        alias: 't',
                        describe: 'Template name.',
                        type: 'string',
                        requiresArg: true
                    },
                    'non-interactive': {
                        describe: 'Require explicit template and modules.',
                        type: 'boolean'
                    },
                    'dry-run': {
                        describe: 'Check conflicts and report review items without writing.',
                        type: 'boolean'
                    },
                    format: formatOption
                }), async (argv) => {
                    const report = await addModules(argv);
                    if (argv.format === 'json') {
                        writeJsonResult(report);
                    } else {
                        const verb = argv.dryRun ? 'Planned' : 'Created';
                        writeTextResult(`${ verb }: ${ report.files.length } files. Review: ${ report.review.length } items.`);
                    }
                }), async () => {
            writeTextResult(await parser.getHelp());
        })
        // 保存用户级模板仓库配置
        .command(
            'config <operation> <key> <value>',
            `Config ${ CLI_NAME } options.`,
            (yargs) => yargs
                .positional('operation', {
                    choices: ['set']
                })
                .positional('key', {
                    describe: 'The key to set value at.',
                    type: 'string'
                })
                .positional('value', {
                    describe: 'The value to set.',
                    type: 'string'
                }),
            (argv) => {
                config.setConfig(argv.key, argv.value);
            })
        // 输出随包发布的离线使用指南
        .command('guide', 'Read the bundled offline CLI guide.', (builder) => builder
            .option('lang', {
                describe: 'Language of the guide.',
                choices: [
                    'en',
                    'zh-cn'
                ],
                default: 'en',
                requiresArg: true
            }), async (argv) => {
                const file = argv.lang === 'zh-cn' ? 'agent.zh-cn.md' : 'agent.md';
                writeTextResult(await readFile(new URL(`../../resources/${ file }`, import.meta.url), 'utf8'));
            })
        // 查询缓存模板并校验模块组合
        .command('get <resource> [name]', 'Query cached resources: template or templates.', (builder) => builder
            .positional('resource', {
                type: 'string',
                choices: [
                    'template',
                    'templates'
                ]
            })
            .positional('name', {
                describe: 'Template name. Omit to list templates.',
                type: 'string'
            })
            .option('repo', {
                alias: 'r',
                requiresArg: true,
                describe: 'Repository tag.',
                type: 'string'
            })
            .options(selectionOptions), async (argv) => {
                const result = await getTemplates(argv);
                if (argv.format === 'json') {
                    writeJsonResult(result);
                } else {
                    writeTemplateText(result);
                }
            })
        // 更新本地模板缓存
        .command(
            [
                'update [repo]',
                'up [repo]'
            ],
            'Update local repository cache.',
            (yargs) => yargs
                .positional('repo', {
                    describe: 'Template repository to update.',
                    type: 'string'
                }),
            async (argv) => {
                await RepoActions.updateRepo(argv.repo);
            })
        // 按模板对齐目标工程的依赖声明
        .command(
            'upgrade [target]',
            'Upgrade local project with template.',
            (yargs) => yargs
                .positional('target', {
                    describe: 'Target project directory.',
                    type: 'string'
                })
                .options({
                    repo: {
                        alias: 'r',
                        requiresArg: true,
                        describe: 'Template repository to use.',
                        type: 'string'
                    },
                    template: {
                        alias: 't',
                        requiresArg: true,
                        describe: 'Template to use.',
                        type: 'string'
                    },
                    strict: {
                        alias: 's',
                        describe: 'Use strict version rule to upgrade.',
                        type: 'boolean'
                    },
                    'dry-run': {
                        describe: 'Preview dependency changes.',
                        type: 'boolean'
                    },
                    format: formatOption,
                    output: {
                        describe: 'Write the full report to this file.',
                        requiresArg: true,
                        type: 'string'
                    }
                }),
            async (argv) => {
                try {
                    const { report, label, updated, output } = await UpgradeActions.upgradeProject(argv);
                    if (argv.format === 'json') {
                        writeJsonResult(output ? {
                            status: report.status,
                            updated,
                            output
                        } : report);
                    } else {
                        writeTextResult(upgradeSummary(report, label));
                        if (output) {
                            writeTextResult(`Report: ${ output }`);
                        }
                    }
                } catch (error) {
                    const failure = CliError.from(error);
                    failure.result = {
                        schemaVersion: UPGRADE_REPORT_VERSION,
                        command: 'upgrade',
                        status: 'failed'
                    };
                    throw failure;
                }
            }
        )
        // 清理本地仓库缓存
        .command(
            'clean [repo]',
            'Clear local repository cache.',
            (yargs) => yargs
                .positional('repo', {
                    describe: 'Repository to clear. Use "all" to clear all repositories.',
                    default: ALL_REPO_TAG,
                    type: 'string'
                }),
            (argv) => {
                RepoActions.clearRepoStorage(argv.repo);
            })
        // 移除仓库配置并清理对应缓存
        .command(
            [
                'remove <repo>',
                'rm <repo>'
            ],
            'Remove selected repository.',
            (yargs) => yargs
                .positional('repo', {
                    describe: 'Repository to remove.',
                    default: ALL_REPO_TAG,
                    type: 'string'
                }),
            (argv) => {
                RepoActions.removeRepo(argv.repo);
            })
        .options({
            verbose: {
                alias: 'v',
                describe: 'Show debug info.',
                type: 'boolean'
            }
        })
        .scriptName(CLI_NAME)
        .version(pkg.version)
        .detectLocale(false);
    await parser.parseAsync();
};
