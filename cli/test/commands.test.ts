import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';

const defaultModules = `modules:
  - name: base
    default: true
  - name: web
    dependencies: [base]
  - name: api
    type: service
    dependencies: [web]`;

const entry = fileURLToPath(new URL('../../index.js', import.meta.url));

/**
 * 为每个用例准备独立的用户配置、模板缓存和工作目录
 * @param t - 测试上下文，用于登记临时目录清理操作
 */
function fixture(t: TestContext) {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'nstarter-cli-'));
    t.after(() => fs.rmSync(cwd, {
        recursive: true,
        force: true
    }));
    const env = {
        ...process.env,
        HOME: cwd,
        USERPROFILE: cwd,
        GIT_AUTHOR_NAME: 'CLI Test',
        GIT_COMMITTER_NAME: 'CLI Test',
        GIT_AUTHOR_EMAIL: 'cli@example.invalid',
        GIT_COMMITTER_EMAIL: 'cli@example.invalid',
        npm_config_offline: 'true',
        npm_config_cache: path.join(cwd, 'npm-cache')
    };

    /**
     * 运行已构建的包入口，关闭标准输入并分别捕获两个输出流
     * @param args - 传给 CLI 子进程的命令和参数
     */
    function run(...args: string[]) {
        return spawnSync(process.execPath, [entry, ...args], {
            cwd,
            env,
            encoding: 'utf8',
            timeout: 4500
        });
    }

    /**
     * 生成含跨组和间接依赖的本地模板，返回模板根目录
     * @param repo - 本次模板所属的仓库标签，默认为 default
     * @param modules - 写入模板配置的 YAML 模块定义，默认包含间接依赖
     */
    function template(repo = 'default', modules = defaultModules) {
        const root = path.join(cwd, '.nstarter', 'repos', repo, 'templates', 'demo');
        fs.mkdirSync(path.join(root, '.ns_template'), {
            recursive: true
        });
        fs.writeFileSync(path.join(root, '.ns_template/module.conf.yml'), 'module_types:\n  - name: service\n' + modules);
        fs.writeFileSync(path.join(root, 'package.json'), '{}');
        fs.writeFileSync(path.join(root, 'main.ts'), '//#module base\nexport const base = true;\n//#endmodule base\n');
        return root;
    }
    return {
        cwd,
        run,
        template
    };
}

test('guide: read offline', (t) => {
    const { cwd, run } = fixture(t);
    const guide = run('guide');
    assert.equal(guide.status, 0, guide.stderr);
    assert.match(guide.stdout, /^# nstarter CLI guide/m);
    assert.deepEqual(fs.readdirSync(cwd), []);
});

test('guide: select Simplified Chinese', (t) => {
    const { run } = fixture(t);
    const guide = run('guide', '--lang', 'zh-cn');
    assert.equal(guide.status, 0, guide.stderr);
    assert.match(guide.stdout, /^# nstarter CLI 使用指南/m);
});

test('get: list empty cache', (t) => {
    const { cwd, run } = fixture(t);
    const list = run('get', 'template', '--format', 'json');
    assert.equal(list.status, 0, list.stderr);
    assert.deepEqual(JSON.parse(list.stdout), {
        items: []
    });
    assert.deepEqual(fs.readdirSync(cwd), []);
});

test('get: filter by repository', (t) => {
    const { cwd, run, template } = fixture(t);
    template();
    template('team');
    fs.writeFileSync(path.join(cwd, '.nstarter/config.json'), JSON.stringify({
        repos: {
            team: 'local.git'
        }
    }));
    const all = run('get', 'templates', '--format=json');
    assert.deepEqual(JSON.parse(all.stdout).items.map((item: { repo: string }) => item.repo), [
        'default',
        'team'
    ]);
    const filtered = run('get', 'template', '--repo', 'team', '--format=json');
    assert.equal(JSON.parse(filtered.stdout).items.length, 1);
});

test('modules: report missing dependencies', (t) => {
    const { cwd, run, template } = fixture(t);
    template();
    const commands = [
        [
            'get',
            'templates',
            'demo'
        ],
        [
            'deploy',
            'target',
            '--name',
            'app',
            '--template',
            'demo',
            '--non-interactive',
            '--no-install'
        ]
    ];
    for (const command of commands) {
        const result = run(...command, '--module', 'api', '--format=json');
        assert.equal(result.status, 2, result.stderr);
        assert.deepEqual(JSON.parse(result.stdout).error.missingModules.sort(), [
            'base',
            'web'
        ]);
    }
    assert.equal(fs.existsSync(path.join(cwd, 'target')), false);
});

test('get: validate module selection', (t) => {
    const { run, template } = fixture(t);
    template();
    const result = run('get', 'template', 'demo', '--module', 'web', '--module', 'base', '--format=json');
    assert.equal(result.status, 0, result.stderr);
    const detail = JSON.parse(result.stdout);
    assert.deepEqual(detail.defaultModules, ['base']);
    assert.deepEqual(detail.selectedModules, [
        'web',
        'base'
    ]);
    assert.equal(detail.modules.find((module: { name: string }) => module.name === 'api').type, 'service');
});

test('get: write text results to stdout', (t) => {
    const { run, template } = fixture(t);
    template();
    const result = run('get', 'templates');
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, 'demo (default)\n');
    assert.doesNotMatch(result.stderr, /demo \(default\)/);
});

test('get: write text errors to stderr', (t) => {
    const { run } = fixture(t);
    const result = run('get', 'template', 'missing');
    assert.equal(result.status, 2, result.stderr);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /Unknown template "missing"/);
});

test('deploy: use default modules', (t) => {
    const { cwd, run, template } = fixture(t);
    template();
    const result = run('deploy', 'target', '--name', 'app', '--template', 'demo', '--non-interactive', '--no-install', '--format=json');
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.match(result.stderr, /create target directories/);
    assert.deepEqual(report.selectedModules, ['base']);
    assert.equal(report.install, 'skipped');
    const target = path.join(cwd, 'target');
    assert.equal(fs.readFileSync(path.join(target, 'main.ts'), 'utf8').trim(), 'export const base = true;');
    const commit = spawnSync('git', [
        'log',
        '-1',
        '--format=%s'
    ], {
        cwd: target
    });
    assert.equal(commit.stdout.toString().trim(), 'initial commit');
});

test('deploy: install without modules', (t) => {
    const { cwd, run, template } = fixture(t);
    template();
    const result = run('deploy', 'target', '--name', 'app', '--template', 'demo', '--no-modules', '--install', '--format=json');
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout).selectedModules, []);
    assert.equal(JSON.parse(result.stdout).install, 'installed');
    assert.equal(fs.readFileSync(path.join(cwd, 'target/main.ts'), 'utf8'), '');
});

test('deploy: require install policy', (t) => {
    const { cwd, run } = fixture(t);
    const result = run('deploy', 'target', '--name', 'app', '--template', 'demo', '--non-interactive', '--format=json');
    assert.equal(result.status, 2, result.stderr);
    assert.match(JSON.parse(result.stdout).error.message, /--install or --no-install/);
    assert.deepEqual(fs.readdirSync(cwd), []);
});

test('cli: reject invalid options', (t) => {
    const { run } = fixture(t);
    for (const args of [[
        'deploy',
        '--module',
        'web',
        '--no-modules'
    ], [
        'deploy',
        '-y'
    ], ['ls']]) {
        const result = run(...args, '--format=json');
        assert.equal(result.status, 2, result.stderr);
        assert.ok(JSON.parse(result.stdout).error.code);
    }
});

test('modules: reject cycles', (t) => {
    const { run, template } = fixture(t);
    template('default', 'modules:\n  - name: a\n    dependencies: [a]');
    const result = run('get', 'template', 'demo', '--no-modules', '--format=json');
    assert.equal(result.status, 2, result.stderr);
    assert.equal(JSON.parse(result.stdout).error.code, 'INVALID_TEMPLATE');
});

test('deploy: prepare missing cache', (t) => {
    const { cwd, run, template } = fixture(t);
    const source = path.resolve(template('seed'), '../..');
    for (const args of [[
        'init',
        '-q'
    ], [
        'add',
        '.'
    ], [
        '-c',
        'user.name=Test',
        '-c',
        'user.email=cli@example.invalid',
        'commit',
        '-qm',
        'seed'
    ]]) {
        const git = spawnSync('git', args, {
            cwd: source,
            encoding: 'utf8'
        });
        assert.equal(git.status, 0, git.stderr);
    }
    fs.writeFileSync(path.join(cwd, '.nstarter/config.json'), JSON.stringify({
        repos: {
            default: source
        }
    }));
    const result = run('deploy', 'project', '--template', 'demo', '--name', 'demo', '--non-interactive', '--no-install', '--format=json');
    assert.equal(result.status, 0, result.stderr + result.stdout);
    assert.equal(JSON.parse(result.stdout).status, 'deployed');
});

test('deploy: report failed install', (t) => {
    const { cwd, run, template } = fixture(t);
    const root = template();
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({
        scripts: {
            postinstall: 'node -e "process.exit(1)"'
        }
    }));
    const result = run('deploy', 'project', '--template', 'demo', '--name', 'demo', '--non-interactive', '--install', '--format=json');
    assert.equal(result.status, 1, result.stderr);
    assert.equal(JSON.parse(result.stdout).error.code, 'INSTALL_FAILED');
    assert.ok(fs.existsSync(path.join(cwd, 'project/.git/HEAD')));
});
