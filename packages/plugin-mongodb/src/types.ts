import type { ParsedUrlQueryInput } from 'querystring';
import type { mongo } from 'mongoose';
import { Types } from 'mongoose';

export interface IMongodbQueryParams extends ParsedUrlQueryInput {
    replicaSet?: string;
}

interface IMongodbServer {
    readonly host: string;
    readonly port?: number;
}

interface IX509Config {
    readonly ca: string;
    readonly cert: string;
    readonly key: string;
}

interface ConnectionInfo {
    /** 构造连接器时传入的逻辑名称。 */
    connectionName: string;
}

interface ConnectionAttempt extends ConnectionInfo {
    attempt: number;
    elapsedMs: number;
}

interface ConnectionAttemptError extends ConnectionAttempt {
    error: unknown;
}

export interface MongodbConnectionEvents {
    /** 以下事件由 connect() 的建连尝试触发。 */
    retry: [event: ConnectionAttemptError];
    timeout: [event: ConnectionAttemptError];
    failure: [event: ConnectionAttemptError];
    recovered: [event: ConnectionAttempt];
    /** 已建立的连接意外断开。 */
    disconnected: [event: ConnectionInfo];
    /** 驱动已重新建立连接。 */
    reconnected: [event: ConnectionInfo];
}

export interface IMongodbConfig {
    readonly servers: IMongodbServer[];
    readonly replicaSet?: string;
    readonly user?: string;
    readonly password?: string;
    readonly timeoutMs?: number;
    readonly startupGraceMs?: number;
    readonly db: string;
    readonly authSource?: string;
    readonly authMechanism?: mongo.AuthMechanism;
    readonly tls?: boolean;
    readonly x509?: IX509Config;
    readonly directConnection?: boolean;
    readonly retryWrites?: boolean;
    readonly srv?: boolean;
    readonly useStableAPI?: boolean;
}

export const ObjectId = Types.ObjectId;

export type ObjectId = Types.ObjectId | mongo.ObjectId;

export type MongoId = ObjectId | string;
