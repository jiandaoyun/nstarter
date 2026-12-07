import { BaseComponent, component, injectComponent } from 'nstarter-core';
import { FooComponent } from './foo.component.js';

@component()
export class BarComponent extends BaseComponent {
    @injectComponent()
    private _fooComponent: FooComponent;

    public async init() {
        this.setReady(true);
    }

    public getStatus() {
        return this._fooComponent.getStatus();
    }

    public async shutdown() {
        await super.shutdown();
    }
}
