import assert from 'node:assert/strict';
import { it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Server, status } from '@grpc/grpc-js';
import { NsError } from 'nstarter-core';
import {
    grpcClient,
    grpcService,
    grpcUnaryCall,
    grpcUnaryMethod,
    loadProtoPackage,
    registerGrpcClientConfig,
    startGrpcServer,
    stopGrpcServer
} from 'nstarter-grpc';

interface TaskConf {
    id: string;
    job: string;
}

interface TaskResult {
    status: string;
    result: string;
}

it('worker: call the template service and shut it down', async (t) => {
    const protoFile = new URL('../../../test/proto/worker.proto', import.meta.url);
    loadProtoPackage({
        protoPath: fileURLToPath(protoFile),
        package: 'worker'
    });

    class TaskHandler {
        /**
         * 返回服务端收到的任务标识和作业名
         * @param task - 客户端提交的任务
         */
        @grpcUnaryMethod()
        public async runTask(task: TaskConf): Promise<TaskResult> {
            return {
                status: 'ok',
                result: `${task.id}/${task.job}`
            };
        }
    }
    grpcService('worker', 'TaskService')(TaskHandler);

    @grpcClient('worker', 'TaskService')
    class TaskClient {
        /**
         * 通过装饰器调用模板中的 RunTask 方法
         * @param task - 待执行的任务
         */
        @grpcUnaryCall()
        public async runTask(task: TaskConf): Promise<TaskResult> {
            throw new Error(`任务 ${task.id} 未经过 gRPC 客户端`);
        }
    }

    // 记录系统实际分配的端口，服务端仍执行真实绑定
    let port = 0;
    const bind = Server.prototype.bindAsync;
    const capturePort: Server['bindAsync'] = function (this: Server, address, credentials, callback) {
        bind.call(this, address, credentials, (error, boundPort) => {
            port = boundPort;
            callback(error, boundPort);
        });
    };
    t.mock.method(Server.prototype, 'bindAsync', capturePort);
    await startGrpcServer({
        port: 0
    });

    const client = new TaskClient();
    const task = {
        id: '42',
        job: 'sync'
    };
    try {
        assert.ok(port > 0);
        registerGrpcClientConfig({
            package: 'worker',
            address: `127.0.0.1:${port}`,
            useSsl: false
        });
        assert.deepEqual(await client.runTask(task), {
            status: 'ok',
            result: '42/sync'
        });
    } finally {
        await stopGrpcServer();
    }
    await assert.rejects(client.runTask(task), (error) => {
        assert.ok(error instanceof NsError);
        assert.equal(error.meta.errcode, status.UNAVAILABLE);
        return true;
    });
});
