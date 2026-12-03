import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCliEnvironment } from './environment.js';

test('cli: reject invalid options', (t) => {
    const { run } = createCliEnvironment(t);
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
