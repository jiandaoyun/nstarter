import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mongo, Types } from 'mongoose';
import { isEmptyMongoId, isEmptyObjectId, ObjectId } from 'nstarter-mongodb';

describe('utils', () => {
    it('isEmptyObjectId', () => {
        assert.equal(isEmptyObjectId(new ObjectId()), false);
        assert.equal(isEmptyObjectId(new ObjectId('64d9ed22d7081437d9fe5b23')), false);
        assert.equal(isEmptyObjectId(new Types.ObjectId()), false);
        assert.equal(isEmptyObjectId(new Types.ObjectId('64d9ed22d7081437d9fe5b23')), false);
        assert.equal(isEmptyObjectId(new mongo.ObjectId()), false);
        assert.equal(isEmptyObjectId(new mongo.ObjectId('64d9ed22d7081437d9fe5b23')), false);
        assert.equal(isEmptyObjectId(null), true);
        assert.equal(isEmptyObjectId(undefined), true);
    });

    it('isEmptyMongoId', () => {
        assert.equal(isEmptyMongoId(new ObjectId()), false);
        assert.equal(isEmptyMongoId(new ObjectId('64d9ed22d7081437d9fe5b23')), false);
        assert.equal(isEmptyMongoId(new Types.ObjectId()), false);
        assert.equal(isEmptyMongoId(new Types.ObjectId('64d9ed22d7081437d9fe5b23')), false);
        assert.equal(isEmptyMongoId(new mongo.ObjectId()), false);
        assert.equal(isEmptyMongoId(new mongo.ObjectId('64d9ed22d7081437d9fe5b23')), false);
        assert.equal(isEmptyMongoId(null), true);
        assert.equal(isEmptyMongoId(undefined), true);
        assert.equal(isEmptyMongoId(''), true);
    });
});
