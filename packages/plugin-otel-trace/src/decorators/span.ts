import type { ISpanFunctionWrapOptions } from '../utils.js';
import { trace } from '@opentelemetry/api';
import { getAsyncActiveSpanFunctionWrap, getActiveSpanFunctionWrap } from '../utils.js';

import { pkg } from '../pkg.js';

/**
 * 跨度跟踪装饰器
 * @desc 用于跟踪类方法的执行过程
 * @param name 标记名称，默认为 `<ClassName>::<MethodName>`
 * @param options
 */
export function span(name?: string, options?: ISpanFunctionWrapOptions) {
    return (target: any, propertyKey: symbol | string, descriptor: PropertyDescriptor) => {
        const spanName = name || `${ target.constructor.name }::${ String(propertyKey) }`;
        const original = descriptor.value;
        const tracer = trace.getTracer(pkg.name);
        descriptor.value = original[Symbol.toStringTag] === 'AsyncFunction'
            ? getAsyncActiveSpanFunctionWrap(original, tracer, spanName, options)
            : getActiveSpanFunctionWrap(original, tracer, spanName, options);
    };
}
