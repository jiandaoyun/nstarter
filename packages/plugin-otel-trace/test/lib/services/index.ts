import { getSvc, registerSvc } from 'nstarter-core';
import { TestService } from './test.service.js';
import { RefService } from './ref.service.js';

registerSvc(TestService);
registerSvc(RefService);

export const testService = getSvc<TestService>(TestService);
export const refService = getSvc<RefService>(RefService);
