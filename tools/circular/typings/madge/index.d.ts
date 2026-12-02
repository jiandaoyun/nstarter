declare module 'madge/lib/output.js' {
    import type { MadgeInstance } from 'madge';
    import type { Ora } from 'ora';

    export function getResultSummary(result: MadgeInstance, startTime: number): void;
    export function circular(spinner: Ora, result: MadgeInstance, cycles: string[][], options: { json?: boolean }): void;
    export function warnings(result: MadgeInstance): void;
}
