import type { BindingScope } from 'inversify';
import { injectable } from 'inversify';
import getDecorators from 'inversify-inject-decorators';
import { componentContainer, componentMetaKey } from '../lib/index.js';
import { camelCase } from '../utils.js';

const { lazyInject } = getDecorators(componentContainer);

/**
 * 组件定义装饰器
 * @param identifier
 * @param scope
 */
export function component<T extends Constructor>(
    scope?: BindingScope,
    identifier?: string
) {
    return (constructor: T) => {
        let id = identifier,
            name = identifier;
        if (!id) {
            id = camelCase(constructor.name);
            name = id.replace(/component/i, '');
        }
        constructor.prototype._name = name;
        Reflect.defineMetadata(componentMetaKey, {
            id,
            originName: constructor.name,
            scope
        }, constructor);
        injectable()(constructor);
    };
}

/**
 * 组件对象引用注入装饰器
 * @param identifier
 */
export function injectComponent(identifier?: string | symbol) {
    return function (target: any, key: string) {
        let id = identifier;
        if (!id) {
            id = camelCase(key);
        }
        return lazyInject(id)(target, key);
    };
}
