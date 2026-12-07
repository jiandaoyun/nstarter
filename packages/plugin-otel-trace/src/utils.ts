import { context, propagation, SpanStatusCode } from '@opentelemetry/api';
import type { Attributes, Span, SpanOptions, Tracer } from '@opentelemetry/api';
import type { Span as SpanClass } from '@opentelemetry/sdk-trace';
import type { ISpanHook } from './types.js';

/**
 * 跨度跟踪结束
 * @param span
 * @param err
 */
export const endSpan = (
    span: Span,
    err?: NodeJS.ErrnoException | null
) => {
    if (err) {
        span.recordException(err);
        span.setStatus({
            code: SpanStatusCode.ERROR,
            message: err.message,
        });
    }
    span.end();
};

export interface ISpanFunctionWrapOptions {
    traceCallback?: boolean;
    onSpanStart?: ISpanHook;
    baggage?: Record<string, string>;
    attributes?: Attributes;
}


/**
 * 函数跨度跟踪方法生成器 (同步), 将span设为context
 * @param original 原始函数
 * @param tracer 跟踪器
 * @param scope 标识
 * @param options 配置参数
 */
export const getActiveSpanFunctionWrap = (
    original: any,
    tracer: Tracer,
    scope: string,
    options?: ISpanFunctionWrapOptions
) => {
    const opts = {
        traceCallback: false,
        ...options
    };
    return function(this: any, ...args: any[]) {
        const parentContext = context.active();
        let currentContext = parentContext;
        if (opts.baggage) {
            let baggage = propagation.getBaggage(parentContext) || propagation.createBaggage();
            Object.entries(opts.baggage).forEach(([key, value]) => {
                baggage = baggage.setEntry(key, { value });
            });
            currentContext = propagation.setBaggage(parentContext, baggage);
        }
        
        const spanOptions: SpanOptions = {};
        if (opts.attributes) {
            spanOptions.attributes = opts.attributes;
        }
        return tracer.startActiveSpan(scope, spanOptions, currentContext, (span)=>{
            if (opts.onSpanStart) {
                opts.onSpanStart.call(this, span as SpanClass);
            }
            const hasCallback = opts.traceCallback && typeof args[args.length - 1] === 'function';
            if (hasCallback) {
                // Callback Function
                const callback = args[args.length - 1];
                args[args.length - 1] = (...cbArgs: any[])=> {
                    if (cbArgs[0] && cbArgs[0] instanceof Error) {
                        endSpan(span, cbArgs[0]);
                    } else {
                        endSpan(span);
                    }
                    return callback.apply(this, cbArgs);
                };
            }
            let result;
            try {
                result = original.apply(this, args);
            } catch (error: any) {
                endSpan(span, error);
                throw error;
            }
            if (!hasCallback) {
                endSpan(span);
            }
            return result;
        });
    };
};


/**
 * 函数跨度跟踪方法生成器 (异步), 将span设为context
 * @param original 原始函数
 * @param tracer 跟踪器
 * @param scope 标识
 * @param options 配置参数
 */
export const getAsyncActiveSpanFunctionWrap = <T>(
    original: (this: any, ...args: any[]) => Promise<T>,
    tracer: Tracer,
    scope: string,
    options?: ISpanFunctionWrapOptions
) => {
    const opts = {
        ...options
    };
    return async function(this: any, ...args: any[]) {
        const parentContext = context.active();
        let currentContext = parentContext;
        if (opts.baggage) {
            let baggage = propagation.getBaggage(parentContext) || propagation.createBaggage();
            Object.entries(opts.baggage).forEach(([key, value]) => {
                baggage = baggage.setEntry(key, { value });
            });
            currentContext = propagation.setBaggage(parentContext, baggage);
        }
        
        const spanOptions: SpanOptions = {};
        if (opts.attributes) {
            spanOptions.attributes = opts.attributes;
        }
        return await tracer.startActiveSpan(scope, spanOptions, currentContext, async (span)=>{
            if (options?.onSpanStart) {
                options.onSpanStart.call(this, span as SpanClass);
            }
            try {
                const result = await original.apply(this, args);
                endSpan(span);
                return result;
            } catch (error: any) {
                endSpan(span, error);
                throw error;
            }
        });
    };
};
