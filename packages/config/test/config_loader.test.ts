import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { FSWatcher } from 'chokidar';
import { ConfigLoader, ConfigLoadEvents } from 'nstarter-config';
import { DemoConfig } from './lib/demo.config.js';
import { ErrorConfig } from './lib/error.config.js';

it('config: load', () => {
    const loader = new ConfigLoader(DemoConfig, {
        files: ['./test/conf.d/config.base'],
        useEnv: true
    });
    assert.equal(loader.initialize().getConfig().system.locale, 'en_us');
});

it('config: include', () => {
    const loader = new ConfigLoader(DemoConfig, {
        files: ['./test/conf.d/config.base'],
        useIncludes: true
    });
    const config = loader.initialize().getConfig();
    assert.equal(config.system.locale, 'zh_cn');
    assert.equal(config.system.timezone, 'UTC');
});

it('config: hot reload', async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'nstarter-config-'));
    const path = join(dir, 'config.json');
    const add = t.mock.method(FSWatcher.prototype, 'add');
    let watcher: FSWatcher | undefined;
    t.after(async () => {
        await watcher?.close();
        await rm(dir, { recursive: true, force: true });
    });
    await writeFile(path, JSON.stringify({ system: { locale: 'en_us' } }));
    const loader = new ConfigLoader(DemoConfig, { files: [path], useHotReload: true });
    const config = loader.initialize().getConfig();
    watcher = add.mock.calls[0].result;
    assert.ok(watcher);
    await once(watcher, 'ready');
    const reloaded = once(loader, ConfigLoadEvents.reload);
    await writeFile(path, JSON.stringify({ system: { locale: 'zh_cn' } }));
    const [[updated]] = await reloaded;
    assert.equal(updated, config);
    assert.equal(config.system.locale, 'zh_cn');
});

it('config: load error', async () => {
    const loader = new ConfigLoader(ErrorConfig, { files: ['./test/conf.d/config.base'] });
    const failed = once(loader, ConfigLoadEvents.init_failed);
    loader.initialize();
    const [[error]] = await failed;
    assert.match(error.message, /bad config/);
});
