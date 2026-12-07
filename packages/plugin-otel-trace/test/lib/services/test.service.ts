import { service, injectService } from 'nstarter-core';
import type { RefService } from './ref.service.js';

@service()
export class TestService {


    @injectService()
    private refService: RefService;

    public func() {
        console.log('run -> TestService::func');
    }

    public async asyncFunc(){
        await Promise.resolve();
        return this.refService.foo();
    }

    public async callbackFunc(callback: Callback) {
        console.log('run -> TestService::callbackFunc');
        callback();
    }

    public async errorFunc() {
        console.log('run -> TestService::errorFunc');
        throw new Error('Test Error');
    }

    public callbackErrorFunc(callback: (err: Error) => void) {
        console.log('run -> TestService::callbackErrorFunc');
        const error = new Error('Test Error');
        queueMicrotask(() => callback(error));
    }
}
