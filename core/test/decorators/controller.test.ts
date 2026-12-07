import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { demoController } from '../example/controllers/index.js';
import { Context } from '../example/context.js';
import { ContextProvider, NsError } from 'nstarter-core';

describe('Controller', () => {
    it('ping', async () => {
        ContextProvider.initialize(Context);
        ContextProvider.startContext();
        const context = ContextProvider.getContext();

        await demoController.doPing();

        assert.equal(context?.traceId, 'test_context');
    });

    it('error', async () => {
        const forwardedError = await new Promise(resolve => {
            demoController.goErrorView({}, {}, resolve);
        });
        assert.ok(forwardedError instanceof NsError);
        assert.equal(forwardedError.name, 'TestError');
        assert.equal(forwardedError.code, 1001);
    });
});
