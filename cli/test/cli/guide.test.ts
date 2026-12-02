import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { createCliEnvironment } from './environment.js';

test('guide: read offline', (t) => {
    const { cwd, run } = createCliEnvironment(t);
    const guide = run('guide');
    assert.equal(guide.status, 0, guide.stderr);
    assert.match(guide.stdout, /^# nstarter CLI guide/m);
    assert.deepEqual(fs.readdirSync(cwd), []);
});

test('guide: select Simplified Chinese', (t) => {
    const { run } = createCliEnvironment(t);
    const guide = run('guide', '--lang', 'zh-cn');
    assert.equal(guide.status, 0, guide.stderr);
    assert.match(guide.stdout, /^# nstarter CLI 使用指南/m);
});
