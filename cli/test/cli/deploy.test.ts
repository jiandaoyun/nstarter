import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createCliEnvironment } from './environment.js';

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
    const { cwd, run, template } = createCliEnvironment(t);
    template();
    const result = run('deploy', 'target', '--name', 'app', '--template', 'demo', '--no-modules', '--install', '--format=json');
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout).selectedModules, []);
    assert.equal(JSON.parse(result.stdout).install, 'installed');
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
    const { cwd, run, template } = createCliEnvironment(t);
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
