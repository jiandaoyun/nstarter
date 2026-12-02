import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { pathToFileURL } from 'node:url';
import { createCliEnvironment } from './environment.js';

/**
 * 创建含三个依赖分组及单边声明的目标工程和缓存模板
 * @param t - 用于隔离工作目录并在测试后清理的测试上下文
 */
function prepareUpgradeProject(t: TestContext) {
    const environment = createCliEnvironment(t);
    const templateDir = environment.template();
    const target = path.join(environment.cwd, 'app');
    fs.mkdirSync(target);
    const manifest = path.join(target, 'package.json');
    const original = JSON.stringify({
        name: 'demo',
        dependencies: {
            z: '~1.0.0',
            a: '^1.0.0',
            local: 'workspace:*',
            own: 'file:../shared'
        },
        devDependencies: {
            build: '1.0.0'
        },
        peerDependencies: {
            peer: '^1.0.0'
        }
    }, null, 4) + '\n';
    fs.writeFileSync(manifest, original);
    fs.writeFileSync(path.join(templateDir, 'package.json'), JSON.stringify({
        dependencies: {
            a: '~2.0.0',
            z: '^2.0.0',
            local: '3.0.0',
            optional: '1.0.0'
        },
        devDependencies: {
            build: '^2.0.0-beta.1'
        },
        peerDependencies: {
            peer: '>=2 <4'
        }
    }));
    return {
        ...environment,
        target,
        templateDir,
        manifest,
        original
    };
}

test('upgrade: preview dependency changes', (t) => {
    const { run, manifest, original } = prepareUpgradeProject(t);
    const result = run('upgrade', 'app', '--template', 'demo', '--dry-run', '--format=json');
    assert.equal(result.status, 0, result.stderr);
    assert.equal(fs.readFileSync(manifest, 'utf8'), original);
    const report = JSON.parse(result.stdout);
    assert.equal(report.schemaVersion, 1);
    assert.equal(report.status, 'planned');
    assert.deepEqual(report.dependencies.map((item: { name: string, action: string, after: string | null }) =>
        [item.name, item.action, item.after]), [
        ['a', 'updated', '^2.0.0'],
        ['local', 'skipped', 'workspace:*'],
        ['optional', 'template-only', null],
        ['own', 'target-only', 'file:../shared'],
        ['z', 'updated', '~2.0.0'],
        ['build', 'updated', '2.0.0-beta.1'],
        ['peer', 'updated', '>=2 <4']
    ]);
    assert.ok(report.dependencies[1].reason);
});

test('upgrade: save full text and summarize changes', (t) => {
    const { cwd, run, manifest } = prepareUpgradeProject(t);
    const result = run('upgrade', 'app', '--template', 'demo', '--output', 'report.txt');
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Updated: 4/);
    assert.match(result.stdout, /\+1 more/);
    assert.match(result.stdout, /Skipped: 1/);
    assert.doesNotMatch(result.stdout, /peerDependencies/);
    const report = fs.readFileSync(path.join(cwd, 'report.txt'), 'utf8');
    assert.match(report, /peerDependencies\/peer \[updated\]/);
    assert.match(report, /local \[skipped\]/);
    assert.match(report, /Template: templates\/demo/);
    assert.equal(JSON.parse(fs.readFileSync(manifest, 'utf8')).dependencies.a, '^2.0.0');
});

test('upgrade: apply strict changes once', (t) => {
    const { cwd, run, manifest, target } = prepareUpgradeProject(t);
    fs.mkdirSync(path.join(target, '.nstarter'));
    fs.writeFileSync(path.join(target, '.nstarter/project.json'), JSON.stringify({
        repo: 'default',
        template: 'demo'
    }));
    const result = run('upgrade', 'app', '--strict', '--format=json', '--output', 'report.json');
    assert.equal(result.status, 0, result.stderr);
    const output = path.join(cwd, 'report.json');
    assert.deepEqual(JSON.parse(result.stdout), {
        status: 'applied',
        updated: 5,
        output
    });
    const report = JSON.parse(fs.readFileSync(output, 'utf8'));
    assert.equal(report.status, 'applied');
    assert.equal(report.dependencies.length, 7);
    const current = JSON.parse(fs.readFileSync(manifest, 'utf8'));
    assert.equal(current.dependencies.a, '~2.0.0');
    assert.equal(current.dependencies.local, '3.0.0');
    assert.equal(current.dependencies.own, 'file:../shared');
    assert.equal(current.dependencies.optional, undefined);

    // 用固定的旧修改时间确认无变化时清单没有被重写
    fs.utimesSync(manifest, 1000, 1000);
    const repeat = run('upgrade', 'app', '--strict');
    assert.equal(repeat.status, 0, repeat.stderr);
    assert.equal(repeat.stdout.trim(), 'No dependency changes (default/demo).');
    assert.equal(fs.statSync(manifest).mtimeMs, 1000000);
});

test('upgrade: reject protected report paths', (t) => {
    const { run, manifest, original, templateDir, target } = prepareUpgradeProject(t);
    fs.mkdirSync(path.join(target, '.nstarter'));
    const record = path.join(target, '.nstarter/project.json');
    for (const output of [manifest, record, path.join(templateDir, 'source.txt')]) {
        const result = run('upgrade', 'app', '--template', 'demo', '--output', output, '--format=json');
        assert.equal(result.status, 2, result.stderr);
        assert.equal(JSON.parse(result.stdout).error.code, 'INVALID_REPORT_PATH');
    }
    assert.equal(fs.readFileSync(manifest, 'utf8'), original);
    assert.equal(fs.existsSync(record), false);
});

test('upgrade: identify clean and modified templates', (t) => {
    const { run, env, templateDir } = prepareUpgradeProject(t);
    const root = path.resolve(templateDir, '../..');
    for (const args of [
        ['init', '-q'],
        ['add', '.'],
        ['commit', '-qm', 'baseline'],
        ['remote', 'add', 'origin', 'https://user:secret@example.invalid/repo.git?token=private']
    ]) {
        const result = spawnSync('git', args, {
            cwd: root,
            env,
            encoding: 'utf8'
        });
        assert.equal(result.status, 0, result.stderr);
    }
    const clean = run('upgrade', 'app', '--template', 'demo', '--dry-run', '--format=json');
    assert.equal(clean.status, 0, clean.stderr);
    const reference = JSON.parse(clean.stdout).template;
    assert.match(reference.revision, /^[a-f0-9]{40,64}$/);
    assert.equal(reference.source, 'https://example.invalid/repo.git');
    fs.writeFileSync(path.join(templateDir, 'new-file.txt'), 'change');
    const dirty = run('upgrade', 'app', '--template', 'demo', '--dry-run', '--format=json');
    assert.equal(dirty.status, 0, dirty.stderr);
    assert.equal(JSON.parse(dirty.stdout).template.revision, undefined);
    assert.match(JSON.parse(dirty.stdout).template.warning, /uncommitted/);
});

test('upgrade: report file failure after apply', (t) => {
    const { cwd, run, env, manifest } = prepareUpgradeProject(t);
    const output = path.join(cwd, 'report.json');
    fs.writeFileSync(output, 'previous report');
    const hook = path.join(cwd, 'report-error.mjs');
    // 仅令报告的最终替换失败，清单仍通过实际 CLI 写入
    fs.writeFileSync(hook, [
        "import fs from 'node:fs';",
        'const rename = fs.renameSync;',
        'fs.renameSync = (source, target) => {',
        "    if (target.endsWith('report.json')) {",
        "        throw new Error('Simulated report failure');",
        '    }',
        '    return rename(source, target);',
        '};'
    ].join('\n'));
    env.NODE_OPTIONS = `--import=${ pathToFileURL(hook).href }`;
    const result = run('upgrade', 'app', '--template', 'demo', '--format=json', '--output', 'report.json');
    assert.equal(result.status, 1, result.stderr);
    const failure = JSON.parse(result.stdout);
    assert.equal(failure.status, 'failed');
    assert.equal(failure.error.code, 'REPORT_WRITE_FAILED');
    assert.equal(failure.error.applied, 4);
    assert.equal(failure.error.path, output);
    assert.equal(fs.readFileSync(output, 'utf8'), 'previous report');
    assert.equal(JSON.parse(fs.readFileSync(manifest, 'utf8')).dependencies.a, '^2.0.0');
    assert.equal(fs.readdirSync(cwd).some((name) => name.endsWith('.tmp')), false);
});

test('upgrade: reject missing inputs before writing', (t) => {
    const { run, manifest, original } = prepareUpgradeProject(t);
    const missing = run('upgrade', 'app', '--format=json');
    assert.equal(missing.status, 2, missing.stderr);
    assert.match(JSON.parse(missing.stdout).error.message, /nstarter get templates/);
    const output = run('upgrade', 'app', '--template', 'demo', '--output', '--format=json');
    assert.equal(output.status, 2, output.stderr);
    assert.equal(JSON.parse(output.stdout).error.code, 'INVALID_ARGUMENT');
    assert.equal(fs.readFileSync(manifest, 'utf8'), original);
});
