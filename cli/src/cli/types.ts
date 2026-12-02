export interface ITemplateConf {
    readonly repo: string;
    readonly template: string;
}

export interface IDeployConf {
    readonly name: string;
    readonly workdir: string;
    readonly modules: string[];
    readonly install: boolean;
}

export interface IModuleArguments {
    module?: string[];
    noModules?: boolean;
}

export interface IDeployArguments extends IModuleArguments {
    name?: string;
    repo?: string;
    template?: string;
    target?: string;
    nonInteractive?: boolean;
    install?: boolean;
    noInstall?: boolean;
    format?: string;
}

export type { IUpgradeArguments } from '../actions/upgrade/types.js';
