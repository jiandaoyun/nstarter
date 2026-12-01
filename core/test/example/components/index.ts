import { registerComponent, getComponent } from 'nstarter-core';
import { beforeLoad } from './before.js';

// 组件加载前的前置行为
beforeLoad();

import { FooComponent } from './foo.component.js';

registerComponent(FooComponent);
export const fooComponent = getComponent<FooComponent>(FooComponent);


import { BarComponent } from './bar.component.js';
registerComponent(BarComponent);
export const barComponent = getComponent<BarComponent>(BarComponent);
