import { getSvc, registerSvc } from 'nstarter-core';

import { PingService } from './ping.service.js';
import { PongService } from './pong.service.js';


registerSvc(PingService);
registerSvc(PongService);

export const pingService = getSvc<PingService>(PingService);
export const pongService = getSvc<PongService>(PongService);
