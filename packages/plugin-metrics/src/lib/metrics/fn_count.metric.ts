import { Counter } from '@prometheus-io/client';
import { BaseMetric } from './base.metric.js';
import type { IFnLabels } from '../../types.js';

class FnCountMetric extends BaseMetric<Counter<string>> {
    protected _metric = new Counter({
        name: 'fn_count_sum',
        help: 'Total Function Call Count',
        labelNames: ['method', 'class']
    });

    public inc(labels: IFnLabels) {
        this._metric.inc(labels);
    }
}

export const fnCountMetric = new FnCountMetric().register();
