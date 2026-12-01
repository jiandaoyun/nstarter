import assert from 'node:assert/strict';
import type { NextFunction } from 'express';
import { ContextProvider, controller } from 'nstarter-core';
import { Errors } from '../errors/index.js';

@controller()
export class DemoController {
    /**
     * POST 请求 & 上下文跟踪示例
     */
    public async doPing() {
        const context = ContextProvider.getContext();
        assert.ok(context);
        context.setTraceId('test_context');
        return {
            'msg': 'pong',
            'traceId': context.traceId
        };
    }

    /**
     * 错误页面示例
     */
    public async goErrorView(_req: unknown, _res: unknown, _next: NextFunction) {
        throw Errors.test(1001);
    };
}
