import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createCliEnvironment } from './environment.js';

test('get: list empty cache', (t) => {
    const { cwd, run } = createCliEnvironment(t);
    const list = run('get', 'template', '--format', 'json');
    assert.equal(list.status, 0, list.stderr);
    assert.deepEqual(JSON.parse(list.stdout), {
        items: []
    });
    assert.deepEqual(fs.readdirSync(cwd), []);
});

test('get: filter by repository', (t) => {
    const { cwd, run, template } = createCliEnvironment(t);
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

test('get: validate module selection', (t) => {
    const { run, template } = createCliEnvironment(t);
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
    const { run, template } = createCliEnvironment(t);
    template();
    const result = run('get', 'templates');
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, 'demo (default)\n');
    assert.doesNotMatch(result.stderr, /demo \(default\)/);
});

test('get: write text errors to stderr', (t) => {
    const { run } = createCliEnvironment(t);
    const result = run('get', 'template', 'missing');
    assert.equal(result.status, 2, result.stderr);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /Unknown template "missing"/);
});
