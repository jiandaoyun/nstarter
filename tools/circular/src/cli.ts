import path from 'path';
import type { MadgeConfig } from 'madge';
import { program } from 'commander';
import ora from 'ora';
import chalk from 'chalk';

import output from 'madge/lib/output.js';
import { CircularChecker, pkg } from './lib/index.js';

interface CliOptions {
    basedir?: string;
    exclude?: string;
    extensions?: string;
    image?: string;
    color: boolean;
    debug: boolean;
    json?: boolean;
    spinner: boolean;
    warning: boolean;
}

program
    .name('nstarter-circular')
    .version(pkg.version)
    .usage('[options] <src...>')
    .argument('[src...]')
    .option('-b, --basedir <path>', 'base directory for resolving paths')
    .option('-x, --exclude <regexp>', 'exclude modules using RegExp')
    .option('-j, --json', 'output as JSON')
    .option('-i, --image <file>', 'write graph to file as an image')
    .option('-l, --layout <name>', 'layout engine to use for graph (dot/neato/fdp/sfdp/twopi/circo)')
    .option('--extensions <list>', 'comma separated string of valid file extensions')
    .option('--no-color', 'disable color in output and image', true)
    .option('--no-spinner', 'disable progress spinner', true)
    .option('--warning', 'show warnings about skipped files', false)
    .option('--debug', 'turn on debug output', false);

/**
 * 获取 CLI 配置参数
 */
const getOptions = () => {
    program.parse();
    const options = program.opts<CliOptions>();

    if (program.args?.length < 1) {
        console.log(program.helpInformation());
        process.exit(1);
    }

    if (options.debug) {
        process.env.DEBUG = '*';
    }
    if (!options.color) {
        process.env.DEBUG_COLORS = 'false';
    }
    return options;
};

const dependencyFilter = (options: CliOptions) => {
    let prevFile: string | undefined;
    // Madge 8 还会传入当前文件和基准目录，社区声明仅列出了第一个参数。
    return (_dependencyFilePath: string, traversedFilePath?: string, baseDir?: string) => {
        if (traversedFilePath && baseDir && prevFile !== traversedFilePath) {
            const relPath = path.relative(baseDir, traversedFilePath);
            const dir = path.dirname(relPath) + '/';
            const file = path.basename(relPath);

            if (options.spinner) {
                spinner.text = chalk.grey(dir) + chalk.cyan(file);
                spinner.render();
            }
            prevFile = traversedFilePath;
        }
        return true;
    };
};

/**
 * 生成循环依赖检查配置参数
 */
const getCheckConfig = (options: CliOptions): MadgeConfig => {
    const config: MadgeConfig = {};
    if (options.basedir) {
        config.baseDir = options.basedir;
    }
    // 排除规则
    if (options.exclude) {
        config.excludeRegExp = [new RegExp(options.exclude)];
    }
    // 扩展名
    if (options.extensions) {
        config.fileExtensions = options.extensions.split(',').map((s) => s.trim());
    }
    if (!options.json) {
        config.dependencyFilter = dependencyFilter(options);
    }
    return config;
};

const options = getOptions();

const spinner = ora({
    text: 'Finding files',
    color: 'white',
    interval: 100000,
    isEnabled: options.spinner,
    isSilent: options.json
});

let exitCode = 0;
const startTime = Date.now();
try {
    if (options.spinner && !options.json) {
        spinner.start();
    }
    const checker = new CircularChecker(program.args, getCheckConfig(options));
    await checker.check();
    spinner.stop();
    // 以 json 形式输出
    if (!options.json) {
        output.getResultSummary(checker.madge, startTime);
    }
    const circular = checker.circular();
    output.circular(spinner, checker.madge, circular, {
        json: options.json
    });
    // 存在循环依赖
    if (circular.length > 0) {
        exitCode = 1;
    }
    // 绘制拓扑图
    if (options.image) {
        const imagePath = await checker.image(options.image);
        spinner.succeed(`${ chalk.bold('Image created at') } ${ chalk.cyan.bold(imagePath) }`);
    }
    if (options.warning && !options.json) {
        output.warnings(checker.madge);
    }
    process.exitCode = exitCode;
} catch (err) {
    spinner.stop();
    console.error('\n%s %s\n', chalk.red('✖'), err instanceof Error ? err.stack : String(err));
    process.exitCode = 1;
}
