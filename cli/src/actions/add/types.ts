import type { ITemplateReference } from '../../types.js';

export interface IAddArguments {
    target?: string;
    repo?: string;
    template?: string;
    module?: string[];
    nonInteractive?: boolean;
    dryRun?: boolean;
}

export interface IAddFile {
    path: string;
    modules: string[];
    status: 'planned' | 'created';
}

interface IAddTemplate extends ITemplateReference {
    directory: string;
}

export interface IConflict {
    path: string;
    reason: string;
}

export interface ILocatedValue {
    state: 'value' | 'location' | 'missing' | 'unreadable';
    value?: string | number | boolean | null;
}

export interface IReviewItem {
    kind:
        | 'section'
        | 'file'
        | 'package'
        | 'script'
        | 'config'
        | 'dependency';
    modules: string[];
    path: string;
    key?: string[];
    marker?: string;
    lines?: number[];
    alternatives?: number[][];
    template?: ILocatedValue;
    target?: ILocatedValue;
    reason?: string;
}

export interface IAddReport {
    schemaVersion: number;
    command: 'add';
    status: 'planned' | 'applied' | 'blocked' | 'failed';
    target: string;
    template: IAddTemplate;
    modules: string[];
    files: IAddFile[];
    conflicts: IConflict[];
    review: IReviewItem[];
}

export interface IFileContent {
    data: Buffer;
    mode: number;
}
