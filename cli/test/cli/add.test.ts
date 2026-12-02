import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { pathToFileURL } from 'node:url';
import { createCliEnvironment } from './environment.js';

const options = [
    '--target',
    'app',
    '--template',
    'demo',
    '--non-interactive',
    '--format=json'
];

const selection = [
    'add',
    'module',
    'cache',
    ...options
];

const moduleDefinition = `modules:
  - name: base
  - name: cache
    files: [src/cache/**, src/shared.ts]
    config: [storage.redis, enabled]
    packages: [sample-package]
    scripts: [check]
    dependencies: [base]`;

/**
 * 准备已有工程和包含独立文件、共享区段及声明的本地模板
 * @param t - 管理临时目录的用例上下文
 */
function prepareAddProject(t: TestContext) {
    const environment = createCliEnvironment(t);
    const source = environment.template('default', moduleDefinition);
    const target = path.join(environment.cwd, 'app');
    for (const root of [source, target]) {
        fs.mkdirSync(path.join(root, 'src/cache'), {
            recursive: true
        });
        fs.mkdirSync(path.join(root, 'conf.d'));
    }
    fs.writeFileSync(path.join(source, 'src/cache/a.ts'), 'export const a = 1;\r\n');
    fs.writeFileSync(path.join(source, 'src/cache/name.txt'), '{{APP_NAME}}');
    fs.writeFileSync(path.join(source, 'src/cache/date.txt'), '{{YEAR}}');
    fs.writeFileSync(path.join(source, 'src/shared.ts'), [
        '//#module base',
        '//#module cache|extra',
        'enableCache();',
        '//#alt',
        '//# fallback();',
        '//#endalt',
        '//#endmodule cache|extra',
        '//#endmodule base'
    ].join('\n'));
    fs.writeFileSync(path.join(source, 'conf.d/settings.yml'), 'storage:\n  redis:\n    port: 1234\nenabled: true\n');
    fs.writeFileSync(path.join(source, 'package.json'), JSON.stringify({
        dependencies: {
            'sample-package': '^2'
        },
        scripts: {
            check: 'node check.js'
        }
    }));
    fs.writeFileSync(path.join(target, 'package.json'), JSON.stringify({
        name: 'existing',
        dependencies: {
            'sample-package': '^1'
        }
    }));
    fs.writeFileSync(path.join(target, 'src/shared.ts'), 'businessEntry();');
    return {
        ...environment,
        target,
        source
    };
}

test('add: preview file and declaration locations', (t) => {
    const { run, target, source } = prepareAddProject(t);
    const result = run(...selection, '--dry-run');
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.status, 'planned');
    assert.equal(report.target, fs.realpathSync(target));
    assert.equal(report.template.directory, fs.realpathSync(source));
    assert.equal(report.conflictCount, undefined);
    assert.deepEqual(report.files.map((file: { path: string }) => file.path), [
        'src/cache/a.ts',
        'src/cache/name.txt'
    ]);
    /**
     * 获取首个指定类别的待评估项
     * @param kind - 本次断言所需的报告类别
     */
    const item = (kind: string) => report.review.find((entry: { kind: string }) => entry.kind === kind);
    const conditional = report.review.find((entry: { marker?: string }) => entry.marker === 'cache|extra');
    assert.deepEqual(conditional.lines, [2, 7]);
    assert.deepEqual(conditional.alternatives, [[4, 6]]);
    assert.equal(item('dependency').marker, 'base');
    assert.equal(item('package').template.value, '^2');
    assert.equal(item('package').target.value, '^1');
    assert.equal(item('script').target.state, 'missing');
    assert.equal(item('config').template.state, 'location');
    assert.equal(item('file').path, 'src/cache/date.txt');
    assert.deepEqual(fs.readdirSync(path.join(target, 'src/cache')), []);
});

test('add: create only independent files', (t) => {
    const { run, target } = prepareAddProject(t);
    const manifest = path.join(target, 'package.json');
    const original = fs.readFileSync(manifest, 'utf8');
    const result = run(...selection);
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.status, 'applied');
    assert.ok(report.files.every((file: { status: string }) => file.status === 'created'));
    assert.equal(fs.readFileSync(path.join(target, 'src/cache/name.txt'), 'utf8'), 'existing\n');
    assert.equal(fs.readFileSync(path.join(target, 'src/cache/a.ts'), 'utf8'), 'export const a = 1;\n');
    assert.equal(fs.readFileSync(path.join(target, 'src/shared.ts'), 'utf8'), 'businessEntry();');
    assert.equal(fs.readFileSync(manifest, 'utf8'), original);
    assert.equal(fs.existsSync(path.join(target, '.nstarter')), false);
    const again = run(...selection);
    assert.equal(again.status, 2, again.stderr);
    assert.equal(JSON.parse(again.stdout).conflicts.length, 2);
});

test('add: block the entire plan on conflicts', (t) => {
    const { run, target, source } = prepareAddProject(t);
    fs.mkdirSync(path.join(source, 'src/cache/nested'));
    fs.writeFileSync(path.join(source, 'src/cache/nested/file.js'), 'code');
    fs.writeFileSync(path.join(target, 'src/cache/name.txt'), 'existing\n');
    for (const options of [['--dry-run'], []]) {
        const result = run(...selection, ...options);
        assert.equal(result.status, 2, result.stderr);
        const report = JSON.parse(result.stdout);
        assert.equal(report.error.code, 'ADD_CONFLICT');
        assert.deepEqual(report.conflicts.map((item: { path: string }) => item.path), [
            'src/cache/name.txt',
            'src/cache/nested/file.js'
        ]);
        assert.equal(fs.existsSync(path.join(target, 'src/cache/a.ts')), false);
        assert.equal(fs.existsSync(path.join(target, 'src/cache/nested')), false);
    }
});

test('add: block redirected directories', (t) => {
    const { run, cwd, target } = prepareAddProject(t);
    const outside = path.join(cwd, 'outside');
    fs.mkdirSync(outside);
    const parent = path.join(target, 'src/cache');
    fs.rmdirSync(parent);
    fs.symlinkSync(outside, parent, 'junction');
    const result = run(...selection);
    assert.equal(result.status, 2, result.stderr);
    assert.equal(JSON.parse(result.stdout).error.code, 'ADD_CONFLICT');
    assert.deepEqual(fs.readdirSync(outside), []);
});

test('add: report a concurrent destination change', (t) => {
    const { run, env, target, cwd } = prepareAddProject(t);
    const hook = path.join(cwd, 'occupy.mjs');
    // 在第二个文件最终创建前占用它，验证已完成状态和后来出现的内容
    fs.writeFileSync(hook, [
        "import fs from 'node:fs';",
        'const link = fs.linkSync;',
        'fs.linkSync = (source, target) => {',
        "    if (target.endsWith('name.txt')) {",
        "        fs.writeFileSync(target, 'concurrent');",
        '    }',
        '    return link(source, target);',
        '};'
    ].join('\n'));
    env.NODE_OPTIONS = `--import=${ pathToFileURL(hook).href }`;
    const result = run(...selection);
    assert.equal(result.status, 1, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.error.code, 'ADD_WRITE_FAILED');
    assert.deepEqual(report.files.map((file: { status: string }) => file.status), ['created', 'planned']);
    assert.equal(fs.readFileSync(path.join(target, 'src/cache/name.txt'), 'utf8'), 'concurrent');
});

test('add: deduplicate shared files and inspect module configuration', (t) => {
    const { run, source, target } = prepareAddProject(t);
    const definition = path.join(source, '.ns_template/module.conf.yml');
    fs.appendFileSync(definition, '\n  - name: extras\n    files: [src/cache/a.ts, conf.d/**]\n');
    fs.writeFileSync(path.join(source, 'conf.d/private.json'), '{"standalone":true}');
    const result = run('add', 'module', 'cache', 'extras', ...options);
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    const shared = report.files.filter((file: { path: string }) => file.path === 'src/cache/a.ts');
    assert.equal(shared.length, 1);
    assert.deepEqual(shared[0].modules, ['cache', 'extras']);
    assert.equal(JSON.parse(fs.readFileSync(path.join(target, 'conf.d/private.json'), 'utf8')).standalone, true);
    assert.equal(fs.existsSync(path.join(target, 'conf.d/settings.yml')), false);
    const nested = report.review.find((item: { kind: string, path: string }) => item.kind === 'file' && item.path === 'conf.d/settings.yml');
    assert.ok(nested);
});

test('add: block unsafe module declarations', (t) => {
    const { run, target, source } = prepareAddProject(t);
    const definition = path.join(source, '.ns_template/module.conf.yml');
    fs.appendFileSync(definition, '\n  - name: unsafe\n    files: [../outside.js]\n');
    const result = run('add', 'module', 'cache', 'unsafe', ...options);
    assert.equal(result.status, 2, result.stderr);
    assert.equal(JSON.parse(result.stdout).conflicts[0].path, '../outside.js');
    assert.deepEqual(fs.readdirSync(path.join(target, 'src/cache')), []);
});

test('add: require an existing project and explicit inputs', (t) => {
    const { run } = prepareAddProject(t);
    const missing = run('add', 'module', ...options);
    assert.equal(missing.status, 2, missing.stderr);
    assert.equal(JSON.parse(missing.stdout).error.code, 'MISSING_INPUT');
    const invalid = run('add', 'module', 'cache', '--target', 'missing', '--template', 'demo', '--format=json');
    assert.equal(invalid.status, 2, invalid.stderr);
    assert.equal(JSON.parse(invalid.stdout).error.code, 'INVALID_TARGET');
});

test('add: show resource help and reject unknown arguments', (t) => {
    const { run } = createCliEnvironment(t);
    const help = run('add');
    assert.equal(help.status, 0, help.stderr);
    assert.match(help.stdout, /nstarter add module/);
    const unknown = run('add', 'app');
    assert.equal(unknown.status, 2, unknown.stderr);
    const flag = run('add', 'module', '--module', 'cache', ...options);
    assert.equal(flag.status, 2, flag.stderr);
    assert.equal(JSON.parse(flag.stdout).error.code, 'INVALID_ARGUMENT');
});

test('add: accept the plural resource in the current project', (t) => {
    const { run, cwd, template } = createCliEnvironment(t);
    template();
    fs.writeFileSync(path.join(cwd, 'package.json'), '{}');
    const result = run('add', 'modules', 'base', '--template', 'demo', '--dry-run', '--format=json');
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.target, fs.realpathSync(cwd));
    assert.deepEqual(report.modules, ['base']);
});
