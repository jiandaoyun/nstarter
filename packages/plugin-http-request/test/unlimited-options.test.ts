import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { EClientAdapter, NsHttpClient } from 'nstarter-http-request';

describe('NsHttpClient 不限大小配置', () => {
    const responseSize = 50 * 1024 * 1024 + 1;
    const requestSize = 10 * 1024 * 1024 + 1;
    let server: Server;
    let url: string;

    beforeEach(async () => {
        server = createServer(async (req, res) => {
            if (req.url === '/download') {
                res.writeHead(200, {
                    'content-type': 'application/octet-stream',
                    'content-length': responseSize
                });
                res.end(Buffer.alloc(responseSize, 1));
                return;
            }

            if (req.url === '/upload') {
                let receivedBytes = 0;
                for await (const chunk of req) {
                    receivedBytes += chunk.length;
                }
                res.writeHead(200, { 'content-type': 'application/json' });
                res.end(JSON.stringify({ receivedBytes }));
                return;
            }

            res.writeHead(404);
            res.end();
        });
        await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
        url = `http://127.0.0.1:${ (server.address() as AddressInfo).port }`;
    });

    afterEach(async () => {
        server.closeAllConnections();
        await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    for (const adapter of [EClientAdapter.axios, EClientAdapter.undici]) {
        describe(adapter, () => {
            it('响应体限制为 -1 时应完整下载超过默认 50 MiB 的内容', async () => {
                const client = new NsHttpClient({
                    adapter,
                    logging: { enabled: false },
                    request: { maxResponseBodySize: -1 }
                });

                const response = await client.get<Buffer>(`${ url }/download`, { responseType: 'arraybuffer' });

                assert.equal(response.data.length, responseSize);
                assert.equal(response.data[0], 1);
                assert.equal(response.data[responseSize - 1], 1);
            });

            it('请求体限制为 -1 时应完整上传超过默认 10 MiB 的内容', async () => {
                const client = new NsHttpClient({
                    adapter,
                    logging: { enabled: false },
                    request: { maxRequestBodySize: -1 }
                });

                const response = await client.post<{ receivedBytes: number }>(
                    `${ url }/upload`, Buffer.alloc(requestSize, 1)
                );

                assert.equal(response.data.receivedBytes, requestSize);
            });

        });
    }
});
