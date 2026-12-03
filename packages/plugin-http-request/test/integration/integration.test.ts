import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { it } from 'node:test';
import { EClientAdapter, HttpError, NsHttpClient, SecurityError } from 'nstarter-http-request';

for (const adapter of [EClientAdapter.axios, EClientAdapter.undici]) {
    it(`integration: send JSON and propagate HTTP errors through ${adapter}`, async (t) => {
        const server = createServer(async (req, res) => {
            if (req.url === '/missing') {
                res.writeHead(404);
                res.end();
                return;
            }
            const chunks: Buffer[] = [];
            for await (const chunk of req) {
                chunks.push(chunk);
            }
            res.setHeader('content-type', 'application/json');
            res.end(JSON.stringify({
                method: req.method,
                url: req.url,
                body: Buffer.concat(chunks).toString()
            }));
        });
        server.listen(0, '127.0.0.1');
        await once(server, 'listening');
        t.after(() => {
            server.closeAllConnections();
            return new Promise<void>(resolve => server.close(() => resolve()));
        });
        const origin = `http://127.0.0.1:${ (server.address() as AddressInfo).port }`;
        const client = new NsHttpClient({
            adapter,
            logging: {
                enabled: false
            }
        });
        const response = await client.post(origin + '/items', {
            id: 42
        }, {
            params: {
                page: 1
            }
        });
        assert.equal(response.status, 200);
        assert.deepEqual(response.data, {
            method: 'POST',
            url: '/items?page=1',
            body: '{"id":42}'
        });
        await assert.rejects(client.get(origin + '/missing'), (error: unknown) => {
            assert.ok(error instanceof HttpError);
            assert.equal(error.status, 404);
            assert.equal(error.response?.status, 404);
            return true;
        });
    });
}

it('integration: reject a blocked address before dispatch', async () => {
    const client = new NsHttpClient({
        security: {
            enableIpValidation: true
        },
        logging: {
            enabled: false
        }
    });
    await assert.rejects(client.get('http://127.0.0.1'), SecurityError);
});
