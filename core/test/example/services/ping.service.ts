import { injectService, service } from 'nstarter-core';
import type { PongService } from './pong.service.js';

@service()
export class PingService {
    @injectService()
    private pongService: PongService;

    public async ping() {
        console.log('ping');
    }

    public pong () {
        this.pongService.pong();
    }
}
