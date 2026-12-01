import { BaseComponent, component } from 'nstarter-core';

@component()
export class FooComponent extends BaseComponent {

    public async init() {
        this.setReady(true);
    }

    public getStatus() {
        return this.isReady() ? 'ready' : 'not_ready';
    }

    public async shutdown() {
        await super.shutdown();
    }
}
