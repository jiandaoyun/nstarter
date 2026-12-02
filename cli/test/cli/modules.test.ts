import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createCliEnvironment } from './environment.js';

test('modules: report missing dependencies', (t) => {
    const { cwd, run, template } = createCliEnvironment(t);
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

test('modules: reject cycles', (t) => {
    const { run, template } = createCliEnvironment(t);
    template('default', 'modules:\n  - name: a\n    dependencies: [a]');
    const result = run('get', 'template', 'demo', '--no-modules', '--format=json');
    assert.equal(result.status, 2, result.stderr);
    assert.equal(JSON.parse(result.stdout).error.code, 'INVALID_TEMPLATE');
});
