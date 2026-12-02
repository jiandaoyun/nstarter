import type { getTemplates } from '../actions/actions.get.js';

/**
 * 将文本结果写入标准输出，补齐行末换行
 * @param text - 命令返回的一行或多行原文
 */
export const writeTextResult = (text: string) => {
    process.stdout.write(text.endsWith('\n') ? text : `${ text }\n`);
};

/**
 * 将结构化结果序列化为一行 JSON
 * @param result - 当前命令的完整结果对象，包括 JSON 模式下的错误结果
 */
export const writeJsonResult = (result: object) => {
    writeTextResult(JSON.stringify(result));
};

/**
 * 按查询范围输出模板列表或模板详情
 * @param result - 已完成校验的模板查询结果，空列表不输出文本
 */
export const writeTemplateText = (result: Awaited<ReturnType<typeof getTemplates>>) => {
    if (result.items) {
        for (const item of result.items) {
            writeTextResult(`${ item.template } (${ item.repo })`);
        }
        return;
    }
    writeTextResult(`${ result.repo }/${ result.template }`);
    writeTextResult(`Default modules: ${ result.defaultModules.join(', ') || '(none)' }`);
    for (const module of result.modules) {
        const dependencies = module.dependencies.length ? ` (requires ${ module.dependencies.join(', ') })` : '';
        writeTextResult(`  ${ module.name } [${ module.type }] ${ module.label }${ dependencies }`);
    }
    if (result.selectedModules) {
        writeTextResult(`Selected modules: ${ result.selectedModules.join(', ') || '(none)' }`);
    }
};
