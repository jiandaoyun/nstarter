import fs from 'node:fs';
import { CliError } from '../cli/error.js';
import { getTemplateReference } from '../repository.js';
import type { IUpgradeArguments, IUpgradeReport } from './upgrade/types.js';
import {
    fullUpgradeText,
    parseManifest,
    planDependencies,
    resolveUpgradePaths,
    UPGRADE_REPORT_VERSION,
    writeAtomic
} from './upgrade/index.js';

/**
 * 预览或应用依赖升级，按参数保存完整报告
 * @param args - 工程位置、模板选择、依赖对齐策略和报告输出选项
 */
export const upgradeProject = async (args: IUpgradeArguments) => {
    const { target, manifestPath, repo, template, upstreamPath, output } = resolveUpgradePaths(args);
    const reference = await getTemplateReference(repo, template);

    // 预览和写回使用同一份差异，模板读取及报告路径检查在工程写入前完成
    const upstream = parseManifest(fs.readFileSync(upstreamPath, 'utf8'), upstreamPath);
    const original = fs.readFileSync(manifestPath, 'utf8');
    const manifest = parseManifest(original, manifestPath);
    const strict = args.strict ?? false;
    const dependencies = planDependencies(manifest, upstream, strict);
    const updated = dependencies.filter((item) => item.action === 'updated').length;
    const report: IUpgradeReport = {
        schemaVersion: UPGRADE_REPORT_VERSION,
        command: 'upgrade',
        status: updated ? 'planned' : 'unchanged',
        target,
        strict,
        template: reference,
        dependencies
    };
    if (updated && !args.dryRun) {
        // 保留现有缩进和换行风格，成功替换清单后才标记为已应用
        const indent = /^[ \t]+(?=")/m.exec(original)?.[0] ?? 2;
        const ending = original.includes('\r\n') ? '\r\n' : '\n';
        const content = JSON.stringify(manifest, null, indent).replace(/\n/g, ending);
        writeAtomic(manifestPath, content + (original.endsWith('\n') ? ending : ''));
        report.status = 'applied';
    }
    if (output) {
        // 报告基于最终执行状态生成，保存失败时向调用方说明已应用的变更数
        try {
            const content = args.format === 'json' ? JSON.stringify(report, null, 2) + '\n' : fullUpgradeText(report);
            writeAtomic(output, content);
        } catch (error) {
            const applied = report.status === 'applied' ? updated : 0;
            throw new CliError('REPORT_WRITE_FAILED', `Applied ${ applied } updates. Cannot save report "${ output }": ${ (error as Error).message }`, {
                applied,
                path: output
            }, 1);
        }
    }
    return {
        report,
        label: `${ repo }/${ template }`,
        updated,
        output
    };
};
