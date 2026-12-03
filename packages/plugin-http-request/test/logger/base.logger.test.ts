import assert from 'node:assert/strict';
import { it } from 'node:test';
import { ELogLevel, NullLogger, type ILogger } from 'nstarter-http-request';
import { TestLogger } from '../venv.js';

it('logger: filter all levels at the configured threshold', () => {
    const levels = [
        ELogLevel.DEBUG,
        ELogLevel.INFO,
        ELogLevel.WARN,
        ELogLevel.ERROR
    ];
    const logger = new TestLogger();
    assert.equal(logger.getMinLevel(), ELogLevel.INFO);
    for (const [index, minLevel] of levels.entries()) {
        logger.setMinLevel(minLevel);
        assert.equal(logger.getMinLevel(), minLevel);
        logger.logs.length = 0;
        for (const level of levels) {
            logger[level]('test');
        }
        const recorded = logger.logs.map(entry => entry.level);
        assert.deepEqual(recorded, levels.slice(index), minLevel);
    }
});

it('logger: accept every level on the null logger', () => {
    const logger: ILogger = new NullLogger();
    for (const level of Object.values(ELogLevel)) {
        logger[level]('test', {});
    }
});
