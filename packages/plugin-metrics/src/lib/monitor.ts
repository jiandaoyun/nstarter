import type { IFnLabels, IReqLabels } from '../types.js';
import { reqCountMetric, reqTimeMetric, fnCountMetric, fnTimeMetric } from './metrics/index.js';

export class MetricsMonitor {
    public recordRequest(labels: IReqLabels, time: number) {
        reqCountMetric.inc(labels);
        reqTimeMetric.inc(labels, time);
    }

    public recordFunction(labels: IFnLabels, time: number) {
        fnCountMetric.inc(labels);
        fnTimeMetric.inc(labels, time);
    }
}

export const metricsMonitor = new MetricsMonitor();
