/**
 * 基础日志记录器测试
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    ELogLevel,
    NullLogger
} from 'nstarter-http-request';
import { TestLogger } from '../venv.js';

describe('BaseLogger', () => {
    describe('构造函数', () => {
        it('应该使用默认日志级别 INFO', () => {
            const logger = new TestLogger();
            assert.equal(logger.getMinLevel(), ELogLevel.INFO);
        });

        it('应该使用指定的日志级别', () => {
            const logger = new TestLogger(ELogLevel.DEBUG);
            assert.equal(logger.getMinLevel(), ELogLevel.DEBUG);
        });

        it('应该支持所有日志级别', () => {
            const levels = [ELogLevel.DEBUG, ELogLevel.INFO, ELogLevel.WARN, ELogLevel.ERROR];

            for (const level of levels) {
                const logger = new TestLogger(level);
                assert.equal(logger.getMinLevel(), level);
            }
        });
    });

    describe('setMinLevel', () => {
        it('应该能够更改日志级别', () => {
            const logger = new TestLogger(ELogLevel.INFO);
            assert.equal(logger.getMinLevel(), ELogLevel.INFO);

            logger.setMinLevel(ELogLevel.DEBUG);
            assert.equal(logger.getMinLevel(), ELogLevel.DEBUG);

            logger.setMinLevel(ELogLevel.ERROR);
            assert.equal(logger.getMinLevel(), ELogLevel.ERROR);
        });

        it('应该立即影响日志过滤行为', () => {
            const logger = new TestLogger(ELogLevel.WARN);

            // 初始状态，不应记录 INFO
            logger.info('Info message 1');
            assert.equal(logger.logs.length, 0);

            // 更改为 INFO 级别
            logger.setMinLevel(ELogLevel.INFO);
            logger.info('Info message 2');
            assert.equal(logger.logs.length, 1);
            assert.equal(logger.logs[0].message, 'Info message 2');
        });
    });

    describe('getMinLevel', () => {
        it('应该返回当前的最小日志级别', () => {
            const logger = new TestLogger(ELogLevel.WARN);
            assert.equal(logger.getMinLevel(), ELogLevel.WARN);
        });

        it('应该反映通过 setMinLevel 的更改', () => {
            const logger = new TestLogger(ELogLevel.INFO);
            assert.equal(logger.getMinLevel(), ELogLevel.INFO);

            logger.setMinLevel(ELogLevel.DEBUG);
            assert.equal(logger.getMinLevel(), ELogLevel.DEBUG);
        });
    });

    describe('shouldLog', () => {
        it('DEBUG 级别应该记录所有日志', () => {
            const logger = new TestLogger(ELogLevel.DEBUG);

            logger.debug('Debug');
            logger.info('Info');
            logger.warn('Warn');
            logger.error('Error');

            assert.equal(logger.logs.length, 4);
        });

        it('INFO 级别应该记录 INFO、WARN、ERROR', () => {
            const logger = new TestLogger(ELogLevel.INFO);

            logger.debug('Debug');
            logger.info('Info');
            logger.warn('Warn');
            logger.error('Error');

            assert.equal(logger.logs.length, 3);
            assert.equal(logger.logs[0].level, ELogLevel.INFO);
            assert.equal(logger.logs[1].level, ELogLevel.WARN);
            assert.equal(logger.logs[2].level, ELogLevel.ERROR);
        });

        it('WARN 级别应该记录 WARN、ERROR', () => {
            const logger = new TestLogger(ELogLevel.WARN);

            logger.debug('Debug');
            logger.info('Info');
            logger.warn('Warn');
            logger.error('Error');

            assert.equal(logger.logs.length, 2);
            assert.equal(logger.logs[0].level, ELogLevel.WARN);
            assert.equal(logger.logs[1].level, ELogLevel.ERROR);
        });

        it('ERROR 级别应该只记录 ERROR', () => {
            const logger = new TestLogger(ELogLevel.ERROR);

            logger.debug('Debug');
            logger.info('Info');
            logger.warn('Warn');
            logger.error('Error');

            assert.equal(logger.logs.length, 1);
            assert.equal(logger.logs[0].level, ELogLevel.ERROR);
        });
    });

    describe('日志级别层级', () => {
        it('应该正确实现日志级别的优先级', () => {
            const levels = [ELogLevel.DEBUG, ELogLevel.INFO, ELogLevel.WARN, ELogLevel.ERROR];

            // 验证每个级别都只记录大于等于其优先级的日志
            for (let i = 0; i < levels.length; i++) {
                const logger = new TestLogger(levels[i]);

                logger.debug('Debug');
                logger.info('Info');
                logger.warn('Warn');
                logger.error('Error');

                // 应该记录从当前级别到 ERROR 的所有日志
                assert.equal(logger.logs.length, 4 - i);
            }
        });
    });

    describe('元数据处理', () => {
        it('应该正确传递元数据', () => {
            const logger = new TestLogger(ELogLevel.DEBUG);
            const meta = { key: 'value', number: 123 };

            logger.info('Test message', meta);

            assert.equal(logger.logs.length, 1);
            assert.deepEqual(logger.logs[0].meta, meta);
        });

        it('应该处理 undefined 元数据', () => {
            const logger = new TestLogger(ELogLevel.DEBUG);

            logger.info('Test message');

            assert.equal(logger.logs.length, 1);
            assert.equal(logger.logs[0].meta, undefined);
        });

        it('应该处理空对象元数据', () => {
            const logger = new TestLogger(ELogLevel.DEBUG);

            logger.info('Test message', {});

            assert.equal(logger.logs.length, 1);
            assert.deepEqual(logger.logs[0].meta, {});
        });
    });
});

describe('NullLogger', () => {
    it('应该不记录任何 debug 日志', () => {
        const logger = new NullLogger();
        // 不应该抛出错误，也不应该有任何副作用
        // @ts-ignore
        assert.doesNotThrow(() => logger.debug('Debug message'));
    });

    it('应该不记录任何 info 日志', () => {
        const logger = new NullLogger();
        // @ts-ignore
        assert.doesNotThrow(() => logger.info('Info message'));
    });

    it('应该不记录任何 warn 日志', () => {
        const logger = new NullLogger();
        // @ts-ignore
        assert.doesNotThrow(() => logger.warn('Warn message'));
    });

    it('应该不记录任何 error 日志', () => {
        const logger = new NullLogger();
        // @ts-ignore
        assert.doesNotThrow(() => logger.error('Error message'));
    });

    it('应该接受但忽略元数据', () => {
        const logger = new NullLogger();
        const meta = { key: 'value' };
        // @ts-ignore
        assert.doesNotThrow(() => logger.debug('Message', meta));
        // @ts-ignore
        assert.doesNotThrow(() => logger.info('Message', meta));
        // @ts-ignore
        assert.doesNotThrow(() => logger.warn('Message', meta));
        // @ts-ignore
        assert.doesNotThrow(() => logger.error('Message', meta));
    });

    it('应该能被用作 ILogger 接口的实现', () => {
        const logger: any = new NullLogger();

        // 验证实现了所有必需的方法
        assert.equal(typeof logger.debug, 'function');
        assert.equal(typeof logger.info, 'function');
        assert.equal(typeof logger.warn, 'function');
        assert.equal(typeof logger.error, 'function');
    });
});

describe('ELogLevel 枚举', () => {
    it('应该包含所有日志级别', () => {
        assert.equal(ELogLevel.DEBUG, 'debug');
        assert.equal(ELogLevel.INFO, 'info');
        assert.equal(ELogLevel.WARN, 'warn');
        assert.equal(ELogLevel.ERROR, 'error');
    });

    it('应该有正确的字符串值', () => {
        const levels = Object.values(ELogLevel);
        assert.ok(levels.includes(ELogLevel.DEBUG));
        assert.ok(levels.includes(ELogLevel.INFO));
        assert.ok(levels.includes(ELogLevel.WARN));
        assert.ok(levels.includes(ELogLevel.ERROR));
    });
});

