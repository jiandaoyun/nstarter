/**
 * Copyright (c) 2015-2023, FineX, All Rights Reserved.
 * @author vista@fanruan.com
 * @date 2022/10/15
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { type IKeyedResource, LockManager } from 'nstarter-lock';

describe('LockManager', () => {
    class StubLock implements IKeyedResource {
        #isLocked = false;

        constructor(
            public key: string,
            public acquired: string[]
        ) {
        }

        public async acquire(): Promise<void> {
            this.acquired.push(this.key);
            this.#isLocked = true;
        }

        public async release(): Promise<void> {
            this.#isLocked = false;
        }

        public async tryAcquire(): Promise<boolean> {
            this.acquired.push(this.key);
            this.#isLocked = true;
            return this.#isLocked;
        }

        public isLocked(): boolean {
            return this.#isLocked;
        }
    }

    it('manager: acquire resources in key order', async () => {
        const acquired: string[] = [];
        const [lock1, lock2] = [new StubLock('1', acquired), new StubLock('2', acquired)];
        const lockManager = new LockManager([lock2, lock1]);
        await lockManager.acquire();
        assert.equal(lock1.isLocked(), true);
        assert.equal(lock2.isLocked(), true);
        assert.deepEqual(acquired, ['1', '2']);
    });

    it('manager: try to acquire resources in key order', async () => {
        const acquired: string[] = [];
        const [lock1, lock2] = [new StubLock('1', acquired), new StubLock('2', acquired)];
        const lockManager = new LockManager([lock2, lock1]);
        assert.equal(await lockManager.tryAcquire(), true);
        assert.equal(lock1.isLocked(), true);
        assert.equal(lock2.isLocked(), true);
        assert.deepEqual(acquired, ['1', '2']);
    });

    it('manager: release acquired resources', async () => {
        const acquired: string[] = [];
        const [lock1, lock2] = [new StubLock('1', acquired), new StubLock('2', acquired)];
        const lockManager = new LockManager([lock2, lock1]);
        await lockManager.acquire();
        assert.equal(lock1.isLocked(), true);
        assert.equal(lock2.isLocked(), true);
        await lockManager.release();
        assert.equal(lock1.isLocked(), false);
        assert.equal(lock2.isLocked(), false);
    });

    class RejectLock extends StubLock {
        public override async acquire(): Promise<void> {
            throw new Error();
        }

        public override async tryAcquire(): Promise<boolean> {
            return false;
        }
    }

    it('manager: release acquired resources after failure', async () => {
        const acquired: string[] = [];
        const [lock1, lock2] = [new StubLock('1', acquired), new RejectLock('2', acquired)];
        const lockManager = new LockManager([lock2, lock1]);
        await assert.rejects(() => lockManager.acquire());
        assert.equal(lock1.isLocked(), false);
        assert.equal(lock2.isLocked(), false);
    });
});
