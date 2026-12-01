import querystring from 'querystring';
import { Logger } from 'nstarter-core';
import { EventEmitter } from 'node:events';
import type { Connection, ConnectOptions } from 'mongoose';
import mongoose from 'mongoose';
import type { IMongodbConfig, IMongodbQueryParams, MongodbConnectionEvent } from './types.js';
import { setTimeout as delay } from 'node:timers/promises';
import { RECONNECT_DELAY, STARTUP_NETWORK_CODES } from './constants.js';

const _isObjectEmpty = (obj: {}) =>
    !Object.keys(obj).length;

export let defaultConnection: Connection;

export class MongodbConnector extends EventEmitter<{ connectionState: [MongodbConnectionEvent] }> {
    public readonly connection: Connection;
    private readonly _options: IMongodbConfig;
    private readonly _name: string = '';

    private _connecting?: Promise<void>;

    constructor(options: IMongodbConfig, name?: string) {
        super();
        this._options = options;
        if (name) {
            this._name = name;
        }
        this.connection = mongoose.createConnection();
        // 首次建连失败和主动关闭也可能触发 disconnected，仅转发运行期意外断连。
        let established = false;
        this.connection.on('connected', () => {
            established = true;
        });
        this.connection.on('disconnecting', () => {
            established = false;
        });
        this.connection.on('disconnected', () => {
            if (established) {
                established = false;
                Logger.error(`${ this._tag } mongodb server disconnected`);
                this.emit('connectionState', {
                    connection: this._name,
                    status: 'disconnected'
                });
            }
        });
        this.connection.on('reconnected', () => {
            this.emit('connectionState', {
                connection: this._name,
                status: 'reconnected'
            });
        });
        // 关闭 mongoose 严格查询，保留 non-schema 过滤条件
        mongoose.set('strictQuery', false);
        // 关闭 mongoose upsert 的默认值逻辑（update、findOneAndUpdate）
        mongoose.set('setDefaultsOnInsert', false);
        // 关闭 mongoose 自动建表逻辑
        mongoose.set('autoCreate', false);
    }

    /**
     * 数据库连接入口方法
     */
    public connect() {
        this._connecting ??= this._connectDatabase().finally(() => {
            this._connecting = undefined;
        });
        return this._connecting;
    }

    private async _connectDatabase(): Promise<void> {
        const graceMs = this._options.startupGraceMs ?? 0;
        const started = performance.now();
        let reported = false;
        for (let attempt = 1; ; attempt++) {
            try {
                await this.connection.openUri(this.mongoUri, this.connectionConf);
            } catch (error) {
                const elapsedMs = Math.round(performance.now() - started);
                let status: 'failure' | 'retry' | 'timeout' = 'failure';
                // 宽限期仅适用于可识别的网络错误，认证等错误立即通知下游。
                if (graceMs > 0 && MongodbConnector._isStartupNetworkError(error)) {
                    // 达到宽限期后仅触发一次 timeout，随后继续重试。
                    if (elapsedMs >= graceMs && !reported) {
                        status = 'timeout';
                        reported = true;
                    } else {
                        status = 'retry';
                    }
                }
                if (status !== 'retry') {
                    Logger.error(`${ this._tag } mongodb connection failed, retrying...`, { error });
                }
                this.emit('connectionState', {
                    connection: this._name,
                    attempt,
                    elapsedMs,
                    error,
                    status
                });
                await delay(RECONNECT_DELAY);
                continue;
            }
            if (attempt > 1) {
                this.emit('connectionState', {
                    status: 'recovered',
                    connection: this._name,
                    attempt,
                    elapsedMs: Math.round(performance.now() - started)
                });
            }
            return;
        }
    }

    // 服务选择错误可能包含 DNS、TCP、认证或 TLS 错误。
    private static _isStartupNetworkError(error: unknown): boolean {
        if (!(error instanceof Error)) {
            return false;
        }
        if (error instanceof mongoose.Error.MongooseServerSelectionError) {
            // Mongoose 将驱动的拓扑描述保存在 cause 中；任一节点的非网络错误都应立即上报。
            const topology = error.cause as mongoose.mongo.MongoServerSelectionError['reason'];
            const errors = Array.from(topology?.servers?.values() ?? [], server => server.error).filter(Boolean);
            return errors.length > 0 && errors.every(MongodbConnector._isStartupNetworkError);
        }
        if (error instanceof AggregateError) {
            return error.errors.length > 0 && error.errors.every(MongodbConnector._isStartupNetworkError);
        }
        if (error.cause instanceof Error) {
            return MongodbConnector._isStartupNetworkError(error.cause);
        }
        return ('code' in error && STARTUP_NETWORK_CODES.has(String(error.code)))
            || error.name === 'MongoNetworkTimeoutError';
    }

    private get _tag(): string {
        return `Mongodb${ this._name ? `:${ this._name }` : '' }`;
    }

    private get mongoUri(): string {
        const { db, servers, replicaSet, srv } = this._options;
        let uri;
        // srv连接协议
        if (srv) {
            uri = `mongodb+srv://${ servers[0].host }/${ db }`;
        } else {
            const server = servers.map((server) =>
                `${ server.host }:${ server.port }`
            ).join(',');
            uri = `mongodb://${ server }/${ db }`;
        }
        // 扩展参数配置
        const queryParams: IMongodbQueryParams = {};
        if (replicaSet) {
            // 副本集
            queryParams.replicaSet = replicaSet;
        }
        if (!_isObjectEmpty(queryParams)) {
            uri += '?' + querystring.stringify(queryParams);
        }
        return uri;
    }

    /**
     * 获取数据库连接配置
     */
    private get connectionConf(): ConnectOptions {
        const {
            user, password, db, x509, timeoutMs,
            tls, directConnection, retryWrites,
            authSource, authMechanism,
            useStableAPI
        } = this._options;
        const baseConf: ConnectOptions = {
            user,
            serverSelectionTimeoutMS: timeoutMs || 10000,
            socketTimeoutMS: 0,
            // @see https://github.com/mongodb/node-mongodb-native/blob/4.1/docs/CHANGES_4.0.0.md#connection-pool-options
            maxPoolSize: 10
        };
        /**
         * Azure cosmosDB 必须开启ssl
         */
        if (tls === true) {
            baseConf.tls = true;
        }
        if (directConnection === true) {
            baseConf.directConnection = true;
        }
        // 启用 stable API
        if (useStableAPI === true) {
            baseConf.serverApi = {
                version: '1',
                strict: false,
                deprecationErrors: false
            };
        }
        /**
         * Azure cosmosDB必须将retryWrites设置成false，否则insert操作将失败
         * @see https://github.com/microsoft/vscode-cosmosdb/issues/1343
         */
        if (retryWrites !== undefined) {
            baseConf.retryWrites = retryWrites;
        }
        if (x509 && !_isObjectEmpty(x509)) {
            // x509 认证方式
            return {
                ...baseConf,
                authMechanism: 'MONGODB-X509',
                authSource: '$external',
                tls: true,
                tlsAllowInvalidCertificates: true,
                // 加载证书，如出现异常，直接中断退出
                tlsCAFile: x509.ca,
                tlsCertificateKeyFile: x509.key
            };
        } else {
            // 用户名密码认证
            return {
                ...baseConf,
                authMechanism,
                authSource: authSource ?? db,
                pass: password
            };
        }
    }

    public isReady(): boolean {
        return this.connection.readyState === 1;
    }

    /**
     * 将当前实例设为默认实例 (不允许覆盖)
     */
    public setAsDefault(): boolean {
        if (defaultConnection) {
            return false;
        }
        defaultConnection = this.connection;
        return true;
    }
}
