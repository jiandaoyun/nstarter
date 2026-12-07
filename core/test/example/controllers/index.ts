import { getCtl, registerCtl } from 'nstarter-core';
import { DemoController } from './demo.controller.js';

registerCtl(DemoController);

export const demoController = getCtl<DemoController>(DemoController);
