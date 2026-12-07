/**
 * Copyright (c) 2015-2023, FineX, All Rights Reserved.
 * @author vista@fanruan.com
 * @date 2022/10/15
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { type IResource, LockGuard } from 'nstarter-lock';

describe('LockGuard', () => {
    class StubLock implements IResource {
        #isLocked = false;

        public async acquire(): Promise<void> {
            this.#isLocked = true;
        }

        public async release(): Promise<void> {
            this.#isLocked = false;
        }

        public async tryAcquire(): Promise<boolean> {
            this.#isLocked = true;
            return this.#isLocked;
        }

        public isLocked(): boolean {
            return this.#isLocked;
        }
    }

    it('guard: run callback while holding lock', async () => {
        const lock = new StubLock();
        let hasRun = false;
        await LockGuard
            .withLock(lock)
            .run(async () => {
                assert.equal(lock.isLocked(), true);
                hasRun = true;
            });
        assert.equal(lock.isLocked(), false);
        assert.equal(hasRun, true);
    });

    it('guard: release lock after callback throws', async () => {
        const lock = new StubLock();
        let hasRun = false;
        await assert.rejects(() => LockGuard
            .withLock(lock)
            .run(async () => {
                assert.equal(lock.isLocked(), true);
                hasRun = true;
                throw new Error();
            }));
        assert.equal(lock.isLocked(), false);
        assert.equal(hasRun, true);
    });

    class RejectLock extends StubLock {
        public override async acquire(): Promise<void> {
            throw new Error();
        }
    }

    it('guard: skip callback when acquire rejects', async () => {
        const lock = new RejectLock();
        let hasRun = false;
        await assert.rejects(() => LockGuard
            .withLock(lock)
            .run(async () => {
                hasRun = true;
            }));
        assert.equal(lock.isLocked(), false);
        assert.equal(hasRun, false);
    });
});
