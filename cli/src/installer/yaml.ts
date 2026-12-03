import { binaryTag, CORE_SCHEMA, load, mergeTag, omapTag, pairsTag, setTag, timestampTag } from 'js-yaml';

// 保留旧模板使用的 js-yaml 4 默认标签。
const schema = CORE_SCHEMA.withTags(mergeTag, timestampTag, binaryTag, omapTag, pairsTag, setTag);

export const loadTemplateYaml = (source: string): unknown => {
    if (!source.trim()) {
        return undefined;
    }
    if (source.split(/\r\n?|\n/).every((line) => /^\s*(?:#|$)/.test(line))) {
        return null;
    }
    return load(source, { schema });
};
