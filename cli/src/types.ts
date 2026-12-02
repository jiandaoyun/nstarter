/**
 * 本地仓库标签和模板名，用于标识缓存中的模板
 */
export interface ITemplateConf {
    readonly repo: string;
    readonly template: string;
}

/**
 * 报告中的上游模板引用，包含仓库来源、仓库内路径及可确认的提交号
 */
export interface ITemplateReference {
    source: string;
    path: string;
    revision?: string;
    warning?: string;
}
