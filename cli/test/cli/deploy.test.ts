import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { createCliEnvironment } from './environment.js';

/**
 * 在用例内替换 npm，将调用参数写入当前工作目录，并返回指定的退出码
 * @param t - 管理测试临时目录的上下文
 * @param exitCode - 模拟 npm 安装成功或失败时的退出码
 */
function createNpmInstallEnvironment(t: TestContext, exitCode: 0 | 1) {
    const environment = createCliEnvironment(t);
    const bin = path.join(environment.cwd, 'bin');
    fs.mkdirSync(bin);
    if (process.platform === 'win32') {
        fs.writeFileSync(path.join(bin, 'npm.cmd'), [
            '@echo off',
            '>npm-args.txt echo %*',
            `exit /b ${ exitCode }`
        ].join('\r\n'));
    } else {
        fs.writeFileSync(path.join(bin, 'npm'), [
            '#!/bin/sh',
            'printf "%s\\n" "$@" > npm-args.txt',
            `exit ${ exitCode }`
        ].join('\n'), {
            mode: 0o755
        });
    }
    const pathKey = Object.keys(environment.env).find(key => key.toUpperCase() === 'PATH') ?? 'PATH';
    environment.env[pathKey] = [bin, environment.env[pathKey]].join(path.delimiter);
    return environment;
}

test('deploy: use default modules', (t) => {
    const { cwd, run, template } = createCliEnvironment(t);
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
    const { cwd, run, template } = createNpmInstallEnvironment(t, 0);
    template();
    const result = run('deploy', 'target', '--name', 'app', '--template', 'demo', '--no-modules', '--install', '--format=json');
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout).selectedModules, []);
    assert.equal(JSON.parse(result.stdout).install, 'installed');
    assert.equal(fs.readFileSync(path.join(cwd, 'target/npm-args.txt'), 'utf8').trim(), 'install');
    assert.equal(fs.readFileSync(path.join(cwd, 'target/main.ts'), 'utf8'), '');
});

test('deploy: require install policy', (t) => {
    const { cwd, run } = createCliEnvironment(t);
    const result = run('deploy', 'target', '--name', 'app', '--template', 'demo', '--non-interactive', '--format=json');
    assert.equal(result.status, 2, result.stderr);
    assert.match(JSON.parse(result.stdout).error.message, /--install or --no-install/);
    assert.deepEqual(fs.readdirSync(cwd), []);
});

test('deploy: prepare missing cache', (t) => {
    const { cwd, run, template } = createCliEnvironment(t);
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
    const { cwd, run, template } = createNpmInstallEnvironment(t, 1);
    template();
    const result = run('deploy', 'project', '--template', 'demo', '--name', 'demo', '--non-interactive', '--install', '--format=json');
    assert.equal(result.status, 1, result.stderr);
    assert.equal(JSON.parse(result.stdout).error.code, 'INSTALL_FAILED');
    assert.equal(fs.readFileSync(path.join(cwd, 'project/npm-args.txt'), 'utf8').trim(), 'install');
    assert.ok(fs.existsSync(path.join(cwd, 'project/.git/HEAD')));
});
