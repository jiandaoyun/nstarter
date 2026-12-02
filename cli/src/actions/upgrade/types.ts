import type { TDependencyType } from '../../installer/types.js';

export interface IUpgradeArguments {
    target?: string;
    repo?: string;
    template?: string;
    strict?: boolean;
    dryRun?: boolean;
    format?: string;
    output?: string;
}

export interface IDependencyChange {
    section: TDependencyType;
    name: string;
    before: string | null;
    templateSpec: string | null;
    after: string | null;
    action:
        | 'updated'
        | 'target-only'
        | 'template-only'
        | 'skipped';
    reason?: string;
}

export interface ITemplateReference {
    source: string;
    path: string;
    revision?: string;
    warning?: string;
}

export interface IUpgradeReport {
    schemaVersion: number;
    command: 'upgrade';
    status:
        | 'planned'
        | 'applied'
        | 'unchanged';
    target: string;
    strict: boolean;
    template: ITemplateReference;
    dependencies: IDependencyChange[];
}
