---
title: "装饰器索引"
sidebar_position: 1
---

# 装饰器索引

按包查阅 nstarter 装饰器的用途、作用位置和调用写法。

## nstarter-core

### 组件与服务

- `@component(scope?, identifier?)` <span className="badge" data-decorator="class">类</span>

  声明组件的作用域和注册标识。默认使用单例，标识取类名的驼峰形式。

- `@injectComponent(identifier?)` <span className="badge" data-decorator="property">属性</span>

  从组件容器注入实例。省略标识时，使用属性名的驼峰形式查找组件。

- `@service(identifier?)` <span className="badge" data-decorator="class">类</span>

  声明业务服务，默认使用类名的驼峰形式作为注册标识。

- `@injectService(identifier?)` <span className="badge" data-decorator="property">属性</span>

  从同一服务域注入服务。省略标识时，使用属性名的驼峰形式查找服务。

需要隔离服务域时，使用 `getScopedServiceDecorators(scope)` 取得该域的一对 `service` 和 `injectService`。注册与注入示例见[组件管理](../advanced/elements/components.md)和[业务服务](../advanced/elements/services.md)。

### 控制器与实体

- `@controller(id?)` <span className="badge" data-decorator="class">类</span>

  声明路由控制器，默认使用全小写类名作为注册标识。见[路由控制器](../advanced/elements/controllers.md)。

- `@injectEntityProperty()` <span className="badge" data-decorator="class">类</span>

  无参实例化该类，将实例的 `properties` 写入类元数据，供 `getEntityProperty(类)` 读取。

- ~~`@injectController(id?)`~~ <span className="badge" data-decorator="property">属性</span> <span className="badge" data-decorator="deprecated">已弃用</span>

  按标识注入控制器。多个控制器需要共享业务逻辑时，建议将逻辑提取到服务层。

## nstarter-entity

- `@entityAttr(itemCtor?)` <span className="badge" data-decorator="property">属性</span>

  声明嵌套实体。单个实体属性可通过声明类型推断。数组和字典需传入元素或值的构造函数，例如 `@entityAttr(UserEntity)`。见[实体管理](../extension/plugins/entity.md)。

## nstarter-cache

- `@cacheGet(cache, options?)` <span className="badge" data-decorator="method">方法</span>

  命中时直接返回缓存值。未命中时执行方法，将非 `undefined` 的结果写入缓存。

- `@cachePut(cache, options?)` <span className="badge" data-decorator="method">方法</span>

  每次都执行方法，将非 `undefined` 的结果写入缓存。

- `@cacheEvict(cache, options?)` <span className="badge" data-decorator="method">方法</span>

  在方法成功后删除对应缓存，并返回原方法的结果。

- `@cacheKey` <span className="badge" data-decorator="parameter">参数</span>

  标记用于生成缓存键的入参，例如 `@cacheKey userId: string`。使用固定键时，可直接在方法装饰器的 `options.key` 中指定。

缓存管理器的实现和调用示例见[缓存管理](../extension/plugins/cache.md)。

## nstarter-mongodb

- `@transaction(options?, connection?)` <span className="badge" data-decorator="method">方法</span>

  在指定连接上开启事务，并向 `@repoSession` 标记的参数传入会话。省略连接时，需在装饰器求值前设置默认连接。

- `@repoSession` <span className="badge" data-decorator="parameter">参数</span>

  标记接收事务会话的参数，例如 `@repoSession session?: ClientSession`。将该会话传给需要参与同一事务的数据库操作。见 [MongoDB 事务示例](../extension/plugins/mongodb.md#装饰器)。

## nstarter-grpc

### 客户端

- `@grpcClient(pkg?, service?)` <span className="badge" data-decorator="class">类</span>

  指定客户端调用的 `.proto` 包和服务。省略参数时使用默认包，并从类名推导服务名。

- `@grpcUnaryCall()` <span className="badge" data-decorator="method">方法</span>

  发送一元请求并等待单个响应。

- `@grpcStreamingCall()` <span className="badge" data-decorator="method">方法</span>

  发送一个请求，取得可读流后按事件接收服务端响应。

### 服务端

- `@grpcService(pkg?, service?)` <span className="badge" data-decorator="class">类</span>

  将该类的处理方法注册到指定的 `.proto` 服务。

- `@grpcUnaryMethod()` <span className="badge" data-decorator="method">方法</span>

  处理一元请求，返回单个异步结果。

- `@grpcStreamingMethod()` <span className="badge" data-decorator="method">方法</span>

  接收请求和调用对象，通过调用对象向客户端逐条写入响应。

## nstarter-metrics

- `@profiler(minTimeMS?)` <span className="badge" data-decorator="method">方法</span>

  方法成功完成且耗时大于阈值时，按类名和方法名累计调用次数与耗时。阈值单位为毫秒，默认值为 `0`。见[监控指标](../extension/plugins/metrics.md)。

## nstarter-otel-trace

- `@span(name?, options?)` <span className="badge" data-decorator="method">方法</span>

  为一次方法调用创建 OpenTelemetry span，默认名称为 `类名::方法名`。可通过 `options` 设置 attributes 和 baggage。见[链路跟踪](../extension/plugins/otel-trace.md)。
