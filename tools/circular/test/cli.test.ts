import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { it, type TestContext } from 'node:test';
import { createRequire } from 'node:module';
import { stripVTControlCharacters } from 'node:util';
import { CircularChecker } from 'nstarter-circular/dist/lib/index.js';

const manifest = createRequire(import.meta.url).resolve('nstarter-circular/package.json');
const pkg = JSON.parse(readFileSync(manifest, 'utf8'));
const cli = join(dirname(manifest), pkg.bin['nstarter-circular']);

function project(t: TestContext, files: Record<string, string>) {
    const dir = mkdtempDisposableSync(join(tmpdir(), 'nstarter-circular-'));
    t.after(() => dir.remove());
    for (const [name, content] of Object.entries(files)) {
        const file = join(dir.path, name);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, content);
    }
    return dir.path;
}

function run(...args: string[]) {
    const result = spawnSync(process.execPath, [cli, ...args], {
        encoding: 'utf8',
        timeout: 4500
    });
    assert.ifError(result.error);
    return result;
}

const cycle = {
    'a.ts': "import './b.js';",
    'b.ts': "import './a.js';"
};

it('prints the package version', () => {
    const result = run('--version');
    assert.equal(result.status, 0);
    assert.equal(result.stdout.trim(), pkg.version);
});

it('reports a runtime cycle as JSON and exits with status 1', (t) => {
    const result = run('--json', project(t, cycle));
    assert.equal(result.status, 1);
    assert.deepEqual(JSON.parse(result.stdout), [['a.ts', 'b.ts']]);
});

it('prints the cycle path when the spinner is disabled', (t) => {
    const result = run('--no-spinner', project(t, cycle));
    assert.equal(result.status, 1);
    assert.match(stripVTControlCharacters(result.stdout), /a\.ts > b\.ts/);
});

it('checks all source arguments', (t) => {
    const root = project(t, {
        'clean.ts': 'export const ready = true;',
        ...cycle
    });
    const result = run('--json', join(root, 'clean.ts'), join(root, 'a.ts'));
    assert.equal(result.status, 1);
    assert.deepEqual(JSON.parse(result.stdout), [['a.ts', 'b.ts']]);
});

it('ignores type-only imports when checking runtime dependencies', (t) => {
    const result = run('--json', project(t, {
        'a.ts': "import './b';\nexport type A = string;",
        'b.ts': "import type { A } from './a';\nexport type B = A;"
    }));
    assert.equal(result.status, 0);
    assert.deepEqual(JSON.parse(result.stdout), []);
});

it('ignores cycles within services and components but reports a cycle crossing into another directory', (t) => {
    const result = run('--json', project(t, {
        'services/a.ts': "import '../components/b';\nimport '../lib/c';",
        'components/b.ts': "import '../services/a';",
        'lib/c.ts': "import '../services/a';"
    }));
    assert.equal(result.status, 1);
    const cycles: string[][] = JSON.parse(result.stdout);
    assert.equal(cycles.length, 1);
    assert.deepEqual(cycles[0].sort(), ['lib/c.ts', 'services/a.ts']);
});

it('honors the exclude pattern', (t) => {
    const result = run('--json', '--exclude', 'b\\.ts$', project(t, cycle));
    assert.equal(result.status, 0);
    assert.deepEqual(JSON.parse(result.stdout), []);
});

it('writes analysis errors to stderr', (t) => {
    const result = run('--json', join(project(t, {}), 'missing'));
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /missing/);
});

it('keeps a flat dependency list for a module shared by two cycles', async () => {
    const checker = new CircularChecker({
        a: ['b', 'c'],
        b: ['a'],
        c: ['a']
    });
    await checker.check();
    assert.deepEqual(checker.madge.obj().a, ['b', 'c']);
    assert.equal(checker.circular().length, 2);
});
