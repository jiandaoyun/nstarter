import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SchemaManager, ValidationError } from 'nstarter-entity';
import { TestEntity } from './entities/test.entity.js';
import { InvalidEntity } from './invalid/invalid.entity.js';
import { AnyItemEntity, ComplexItemEntity, WrapperArrayMapEntity, WrapperEntity } from './entities/wrapper.entity.js';
import { GenericEntity } from './entities/generic.entity.js';

describe('SchemaManager', () => {
    it('before initialization', () => {
        assert.throws(() => SchemaManager.getInstance(), /not been initialized/);
    });

    it('missing definition', () => {
        assert.throws(() => SchemaManager.Initialize('./resources/schema.invalid.json'), /Failed to load/);
    });

    it('initialize', () => {
        const manager = SchemaManager.Initialize('./dist/.build/schema.entities.json');
        manager.setSchemaFormats({ oid: /^[0-9a-f]{24}$/ });
        assert.equal(SchemaManager.getInstance(), manager);
    });

    it('duplicate initialization', () => {
        assert.throws(() => SchemaManager.Initialize(), /initialized once/);
    });
});

describe('Schema Validation', () => {
    it('Normal', () => {
        const test = new TestEntity({
            width: 1,
            height: 2
        });
        const result = test.toJSON();
        assert.equal(test.ignore, 'ignored');
        assert.deepEqual(result, {
            width: 1,
            height: 2,
            meta: {}
        });
    });

    it('Empty', () => {
        const test = new TestEntity();
        const result = test.toJSON();
        assert.equal(result, null);
    });

    it('Invalid parameters', () => {
        assert.throws(() => new TestEntity({ width: 1, height: -2, extra: 3 }), ValidationError);
    });

    it('Extra parameters', () => {
        const test = new TestEntity({
            width: 1,
            height: 2,
            extra: 3
        });
        const result = test.toJSON();
        assert.deepEqual(result, {
            width: 1,
            height: 2,
            meta: {}
        });
    });
});

describe('Nested Entity', () => {
    it('Normal', () => {
        const test = new WrapperEntity({
            items: [{
                width: 1,
                height: 2
            }],
            item: {
                width: 3,
                height: 4
            },
            itemMap: {
                x: {
                    width: 5,
                    height: 6
                }
            },
            arr: ['a', 'b']
        });
        assert.ok(test.item instanceof TestEntity);
        assert.equal(test.item.ignore, 'ignored');
        assert.ok(test.items[0] instanceof TestEntity);
        assert.ok(test.itemMap?.x instanceof TestEntity);
        const result = test.toJSON();
        assert.deepEqual(result, {
            arr: ['a', 'b'],
            item: {
                width: 3,
                height: 4,
                meta: {}
            },
            items: [{
                width: 1,
                height: 2,
                meta: {}
            }],
            itemMap: {
                x: {
                    width: 5,
                    height: 6,
                    meta: {}
                }
            }
        });
    });

    it('reload nested entity', () => {
        const entity = new WrapperEntity({
            item: { width: 1, height: 2 }, items: [{ width: 3, height: 4 }], arr: []
        });
        entity.fromJSON({
            item: { width: '5', height: 6 }, items: [{ width: 7, height: 8 }], arr: []
        });
        assert.ok(entity.item instanceof TestEntity);
        assert.equal(entity.item.width, 5);
        assert.equal(entity.item.ignore, 'ignored');
    });

    it('Item Instance', () => {
        const item = new TestEntity({
            width: 1,
            height: 2
        });
        const test = new WrapperEntity({
            items: [item],
            item,
            arr: [1, 2]
        });
        const result = test.toJSON();
        assert.deepEqual(result, {
            item: {
                width: 1,
                height: 2,
                meta: {}
            },
            items: [{
                width: 1,
                height: 2,
                meta: {}
            }],
            arr: ['1', '2']
        });
    });

    it('ArrayMap', () => {
        const test = new WrapperArrayMapEntity({
            itemArrayMap: {
                x: [{
                    width: 1,
                    height: 2
                }]
            }
        });
        const result = test.toJSON();
        // 不支持场景
        assert.notDeepEqual(result, {
            itemArrayMap: {
                x: [{
                    width: 1,
                    height: 2
                }]
            }
        });
    });

    it('OptionalAttribute', () => {
        const test = new WrapperArrayMapEntity({
            itemArray: undefined,
            itemArrayMap: undefined
        });
        const result = test.toJSON();
        assert.notDeepEqual(result, {
            itemArray: [],
            itemArrayMap: {}
        });
    });

    it('AnyItem', () => {
        const test = new AnyItemEntity({
            anyItem: [{
                width: 1,
                height: 2
            }],
            anyMap: {
                x: [{
                    width: 3,
                    height: 4
                }]
            },
            extra: 1
        });
        const result = test.toJSON();
        // 不支持场景
        assert.deepEqual(result, {
            anyItem: [{
                width: 1,
                height: 2
            }],
            anyMap: {
                x: [{
                    width: 3,
                    height: 4
                }]
            }
        });
    });

    it('ComplexItem', () => {
        const test = new ComplexItemEntity({
            item: {
                foo: {
                    width: 1,
                    height: 2
                },
                bar: {
                    baz: 'test',
                    qux: {
                        width: 3,
                        height: 4
                    }
                }
            }
        });
        const result = test.toJSON();
        assert.deepEqual(result, {
            item: {
                foo: {
                    width: 1,
                    meta: {},
                    height: 2
                },
                bar: {
                    baz: 'test',
                    qux: {
                        width: 3,
                        meta: {},
                        height: 4
                    }
                }
            }
        });
    });
});

describe('Generic Entity', () => {
    it('Generic', () => {
        const test = new GenericEntity<TestEntity>({
            item: {
                width: 1,
                height: -2
            }
        });
        const result = test.toJSON();
        assert.deepEqual(result, {
            item: {}
        });
    });
});

describe('Invalid Entity', () => {
    it('Invalid', () => {
        assert.throws(() => new InvalidEntity(), /Failed to load schema/);
    });
});
