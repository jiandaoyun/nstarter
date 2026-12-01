import { Counter } from '@prometheus-io/client';
import { BaseMetric } from './base.metric.js';
import type { IReqLabels } from '../../types.js';

class ReqTimeMetric extends BaseMetric<Counter<string>> {
    protected _metric =  new Counter({
        name: 'req_time_sum',
        help: 'Total Request Time',
        labelNames: ['method', 'status', 'path']
    });

    public inc(labels: IReqLabels, time: number) {
        this._metric.inc(labels, time);
    }
}

export const reqTimeMetric = new ReqTimeMetric().register();
