import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { Logger } from 'nstarter-core';

import { beforeLoad } from '../example/components/before.js';

describe('Logger', () => {
    before(beforeLoad);

    it('debug', () => {
        Logger.debug('debug');
    });

    it('info', () => {
        Logger.info('info', {
            key: 'key',
            invalid: 'invalid'
        });
    });

    it('warn', () => {
        Logger.warn('warn');
    });

    it('error', () => {
        Logger.error('error');
    });

    it('multiple register', () => {
        assert.throws(
            () => Logger.registerMetaKeyWhitelist(['extra']),
            /Meta key whitelist is already initialized/
        );
    });
});
