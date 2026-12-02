import semver from 'semver';
import { CliError } from '../../cli/error.js';
import type { IPackageConf, TDependencyType } from '../../installer/types.js';
import type { IDependencyChange } from './types.js';

const sections: TDependencyType[] = [
    'dependencies',
    'devDependencies',
    'peerDependencies'
];

/**
 * 读取并验证参与升级的依赖分组，保留清单中其余字段
 * @param content - package.json 原文
 * @param file - 用于定位无效清单的文件路径
 */
export const parseManifest = (content: string, file: string): IPackageConf => {
    try {
        const manifest = JSON.parse(content);
        if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
            throw new Error('Expected an object.');
        }
        for (const section of sections) {
            const deps = manifest[section];
            if (deps !== undefined && (!deps || typeof deps !== 'object' || Array.isArray(deps) ||
                Object.values(deps).some((value) => typeof value !== 'string'))) {
                throw new Error(`Invalid dependency declarations in ${ section }.`);
            }
        }
        return manifest;
    } catch (error) {
        throw new CliError('INVALID_MANIFEST', `Invalid manifest "${ file }": ${ (error as Error).message }`, {
            path: file
        });
    }
};

/**
 * 保留目标精确版本或范围前缀，模板使用比较范围时采用完整声明
 * @param before - 工程中的原始声明
 * @param templateSpec - 模板中的原始声明
 * @returns 可可靠替换的声明，无法判断时返回 undefined
 */
const alignVersion = (before: string, templateSpec: string) => {
    if (!before.trim() || !templateSpec.trim() || !semver.validRange(before) || !semver.validRange(templateSpec)) {
        return;
    }
    if (/[<>]/.test(templateSpec)) {
        return templateSpec;
    }
    const target = /^([~^]?)(\d.+)$/.exec(before);
    const version = templateSpec.replace(/^[~^]/, '');
    if (target && semver.valid(target[2]) && /^\d/.test(version) && semver.valid(version)) {
        return target[1] + version;
    }
    return undefined;
};

/**
 * 按依赖分组及包名生成差异，并在内存清单中应用共有包的变更
 * @param target - 工程清单，调用者决定是否写回
 * @param template - 只读的缓存模板清单
 * @param strict - 是否对共有包采用模板的完整声明
 */
export const planDependencies = (target: IPackageConf, template: IPackageConf, strict: boolean) => {
    const changes: IDependencyChange[] = [];
    // 取两份清单的包名并集并排序，使预览与执行报告保持相同的顺序
    for (const section of sections) {
        const current = target[section] ?? {};
        const upstream = template[section] ?? {};
        const names = new Set([...Object.keys(current), ...Object.keys(upstream)]);
        for (const name of [...names].sort()) {
            const before = Object.hasOwn(current, name) ? current[name] : null;
            const templateSpec = Object.hasOwn(upstream, name) ? upstream[name] : null;
            if (before === templateSpec) {
                continue;
            }
            const change: IDependencyChange = {
                section,
                name,
                before,
                templateSpec,
                after: before,
                action: 'target-only'
            };
            // 单边依赖只记录归属，只有共有包才能改写目标声明
            if (before === null) {
                change.action = 'template-only';
            } else if (templateSpec !== null) {
                const after = strict ? templateSpec : alignVersion(before, templateSpec);
                if (after === before) {
                    continue;
                }
                if (after === undefined) {
                    // 无法安全对齐时保留原声明，让调用者按原因处理
                    change.action = 'skipped';
                    change.reason = 'Cannot align these version specifications in default mode.';
                } else {
                    current[name] = after;
                    change.after = after;
                    change.action = 'updated';
                }
            }
            changes.push(change);
        }
    }
    return changes;
};
