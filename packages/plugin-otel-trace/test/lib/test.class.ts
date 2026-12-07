import { span } from '../setup.js';


export class TestClass {
    private readonly value = 'decorator';

    @span(undefined, { baggage: { suite: 'decorator' }, attributes: { example: true } })
    public func() {
        return this.value;
    }

    @span()
    public async asyncFunc(){
        await Promise.resolve();
        this.func();
    }

    @span('TestClass::callback', {
        traceCallback: true
    })
    public callbackFunc(callback: () => void) {
        console.log('run -> TestClass::callbackFunc');
        callback();
    }

    @span()
    public callbackFuncWithoutTrace(callback: () => void) {
        console.log('run -> TestClass::callbackFunc');
        callback();
    }

    @span()
    public errorFunc() {
        console.log('run -> TestClass::errorFunc');
        throw new Error('Test Error');
    }
}
