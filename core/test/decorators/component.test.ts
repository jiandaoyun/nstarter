import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { barComponent, fooComponent } from '../example/components/index.js';

describe('Component', () => {
    it('foo.getStatus()', async () => {
        assert.equal(fooComponent.getStatus(), 'not_ready');

        await fooComponent.init();
        assert.equal(fooComponent.getStatus(), 'ready');

        await fooComponent.shutdown();
        assert.equal(fooComponent.getStatus(), 'not_ready');
    });

    it('bar.getStatus()', async () => {
        assert.equal(barComponent.getStatus(), 'not_ready');

        await barComponent.init();
        assert.equal(barComponent.getStatus(), 'not_ready');
    });
});
