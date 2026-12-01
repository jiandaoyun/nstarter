# nstarter-mongodb

nstarter-mongodb 用于对 nstarter 项目的 mongodb 数据库连接进行关联，包含连接操作的封装，维持策略，数据库连接的配置结构定义，工具装饰器等内容。

## 安装

```
npm install -s nstarter-mongodb
```

应用需安装 `mongoose >=9.13.1 <10.0.0` 和 `nstarter-core >=1.4.0 <2.0.0`。Mongoose 自带 TypeScript 类型。升级已有模型时请参考 [Mongoose 9 迁移指南](https://mongoosejs.com/docs/migrating_to_9.html)。

### MongoDB 8.3 和 9.0

Mongoose 9.13.1 使用 MongoDB Node.js 驱动 7.9.x。通过 `connector.connection` 可以使用 Mongoose 模型，也可以在连接建立后通过 `connection.db` 调用原生驱动。例如，8.3 的聚合表达式支持 `arrayIndexAs`，9.0 支持重命名时序集合。部署需启用对应服务端特性；`useStableAPI: true` 沿用非严格的 Stable API v1 设置。

## 组件定义

在 nstarter 工程中，使用简单的组件封装定义，即可将数据库连接实例包装为全局公用的 nstarter 组件实例。

```typescript
import { component } from 'nstarter-core';

@component()
export class MongodbComponent extends AbstractComponent {
    private readonly _db: MongodbConnector;

    constructor() {
        super();
        this._db = new MongodbConnector(config.storage.mongodb, this._name);
        // 非必须配置，用于设定全局默认连接数实例
        this._db.setAsDefault();
        this._db.connect().then(() => {
            this.setReady(true);
        });
    }

    public get db() {
        return this._db.connection;
    }

    public isReady(): boolean {
        return this._db.isReady();
    }

    public async shutdown() {
        await this._db.connection.close();
        this.setReady(false);
    }
}
```

### 启动重试与就绪检查

调用 `connect()` 后，首次连接失败会等待 5 秒再试。建议在统一的数据库初始化入口，为每个连接注册同一个监听函数。业务可在调用前订阅 `connector.on('connectionState', event => { ... })`，获取连接状态。

- `startupGraceMs` 默认为 `0`，每次失败触发 `failure`。设置宽限期后，临时网络故障触发 `retry`，达到期限后的首次网络故障触发 `timeout`，随后继续重试。认证、证书等错误直接触发 `failure`。
- 重试成功触发 `recovered`。启动事件包含 `status`、连接名 `connection`、尝试次数 `attempt` 和累计耗时 `elapsedMs`，失败时包含原始 `error`。`failure`、`timeout` 和运行期意外断连会沿用原有 error 日志。
- 就绪探针可通过 `isReady()` 检查数据库连接，存活探针检查进程自身。运行期意外断连和重连通过同一监听函数接收，状态分别为 `disconnected` 和 `reconnected`，可按连接名区分实例。

> [!NOTE]
> 宽限期适用于连接器的启动事件和错误日志。直接监听 `connector.connection` 仍会收到 Mongoose 原生事件。如果 Sentry 已采集连接器错误日志，请移除监听器中针对同一故障的重复上报。其他用途的原生监听器可以保留。

## 装饰器

除了基础的连接管理功能以外，nstarter-mongodb 还提供额外的装饰器，以简化相关场景下的应用。
 
* 事务
  
  提供有 `transaction` 方法装饰器与 `repoSession` 参数装饰装饰器，来向服务的方法中自动注入数据库操作的上下文会话，以实现所有相关的业务操作都可以在同一个数据库事务中被提交。

  ```typescript
  @provideSvc()
  export class UserService {
      @transaction()
      public async userCreateTransaction(
          admin: IUserModel, member: IUserModel, @repoSession sess?: never
      ) {
          await userRepo(sess).createOne(admin);
          await userRepo(sess).createOne(member);
      }
  }
  ```

### 配置结构

nstarter-mongodb 提供了以下的配置参数，可用于配置服务器连接方式，支持 Standalone, Replica Set, Sharded Cluster 三种不同的服务器拓扑架构。鉴权方式支持用户名密码，或者 x.509 证书方式。 

```yaml
mongodb:
  servers:
  - host: server-1
    port: 27017
  - host: server-2
    port: 27017
  replicaSet: rs
  user: user
  password: passw0rd
  timeoutMs: 10000
  db: database
  tls: true
  x509:
      ca: ./conf.d/mongodb-ca.crt
      cert: ./conf.d/mongodb.crt
      key: ./conf.d/mongodb.key
  retryWrites: true
```

针对标准化的配置校验，nstarter-mongodb 提供了标准的 json schema 结构定义，可以按需应用，对相关配置进行校验，以保证服务连接启动的安全性。

```typescript
import { mongodbConfigSchema } from 'nstarter-mongodb';
```

另外，也提供了 typescript 的结构定义

```typescript
import { IMongodbConfig } from 'nstarter-mongodb';
```

## 仓库方法定义

对于仓库操作方法的定义，可以基于 nstarter-mongodb 提供的模板类与工具方法实现，使用 `MongodbRepo` 配合 `repoProvider` 可以支持上下文的数据库 session 管理。当然对于无需使用 session 的场景，也可以选择不使用该特性。

```typescript
import { MongodbRepo, repoProvider } from 'nstarter-mongodb';
import { userModel } from '../models/user.model';

class UserRepo extends MongodbRepo {
    public async createOne(user: IUserModel) {
        return userModel.create([user], {
            session: this._session
        });
    }
}

export const userRepo = repoProvider(UserRepo);
```
