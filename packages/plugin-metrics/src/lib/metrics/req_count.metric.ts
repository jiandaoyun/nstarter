import { BaseMetric } from './base.metric.js';
import { Counter } from '@prometheus-io/client';
import type { IReqLabels } from '../../types.js';

class ReqCountMetric extends BaseMetric<Counter<string>> {
    protected _metric = new Counter({
        name: 'req_count_sum',
        help: 'Total Request Count',
        labelNames: ['method', 'status', 'path']
    });

    public inc(labels: IReqLabels) {
        this._metric.inc(labels);
    }
}

export const reqCountMetric = new ReqCountMetric().register();
