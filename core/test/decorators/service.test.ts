import { describe, it } from 'node:test';
import { pingService, pongService } from '../example/services/index.js';

describe('Circular Call', () => {
    it('PingPong', async () => {
        await pingService.ping();
        pingService.pong();

        await pongService.ping();
        pongService.pong();
    });
});
