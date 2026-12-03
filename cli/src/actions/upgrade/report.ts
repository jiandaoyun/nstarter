import type { IUpgradeReport } from './types.js';

export const UPGRADE_REPORT_VERSION = 1;
const SUMMARY_LIMIT = 3;

/**
 * 生成包含模板标识与变更数的终端摘要，最多列出三项版本变化
 * @param report - 已生成的完整升级报告
 * @param label - 供终端识别模板的仓库标签及名称
 */
export const upgradeSummary = (report: IUpgradeReport, label: string) => {
    const updated = report.dependencies.filter((item) => item.action === 'updated');
    const skipped = report.dependencies.filter((item) => item.action === 'skipped').length;
    if (!updated.length) {
        const summary = `No dependency changes (${ label }).`;
        return skipped ? `${ summary }\nSkipped: ${ skipped }.` : summary;
    }
    // 终端只展示少量逐包明细，剩余变更与跳过项按数量提示
    const verb = report.status === 'planned' ? 'Planned' : 'Updated';
    const lines = [`${ verb }: ${ updated.length } (${ label }).`];
    for (const item of updated.slice(0, SUMMARY_LIMIT)) {
        lines.push(`  ${ item.name }  ${ item.before } -> ${ item.after }`);
    }
    if (updated.length > SUMMARY_LIMIT) {
        lines.push(`  +${ updated.length - SUMMARY_LIMIT } more`);
    }
    if (skipped) {
        lines.push(`Skipped: ${ skipped }.`);
    }
    return lines.join('\n');
};

/**
 * 生成完整文本报告，逐项记录声明、升级决定及模板来源
 * @param report - 与 JSON 报告共用的结构化结果
 */
export const fullUpgradeText = (report: IUpgradeReport) => {
    const { template } = report;
    const lines = [
        `Upgrade ${ report.status } (${ report.target })`,
        `Strict: ${ report.strict }`,
        `Source: ${ template.source }`,
        `Template: ${ template.path }`
    ];
    if (template.revision) {
        lines.push(`Revision: ${ template.revision }`);
    }
    if (template.warning) {
        lines.push(template.warning);
    }
    // 文件报告保留所有条目，让调用者核对原始声明、模板声明及实际结果
    for (const item of report.dependencies) {
        lines.push(`${ item.section }/${ item.name } [${ item.action }] ${ item.before ?? '—' } -> ${ item.after ?? '—' }` +
            ` (template: ${ item.templateSpec ?? '—' })`);
        if (item.reason) {
            lines.push(`  ${ item.reason }`);
        }
    }
    return lines.join('\n') + '\n';
};
