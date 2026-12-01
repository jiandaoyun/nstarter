import { injectService, service } from 'nstarter-core';
import type { PingService } from './ping.service.js';

@service()
export class PongService {
    @injectService()
    private pingService: PingService;

    public pong() {
        console.log('pong');
    }

    public async ping() {
        await this.pingService.ping();
    }
}
