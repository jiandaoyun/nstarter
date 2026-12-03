import _ from 'lodash';
import madge from 'madge';
import type { MadgeConfig, MadgeInstance, MadgeModuleDependencyGraph, MadgePath } from 'madge';

export class CircularChecker {
    private readonly _path: MadgePath;
    private readonly _options: MadgeConfig;
    private _madge!: MadgeInstance;
    private _circular: string[][] = [];

    constructor (path: MadgePath, config?: MadgeConfig) {
        this._path = path;
        this._options = {
            fileExtensions: ['ts'],
            includeNpm: false,
            rankdir: 'LR',
            layout: 'dot',
            detectiveOptions: {
                ts: {
                    mixedImports: true,
                    skipTypeImports: true
                },
                es6: {
                    mixedImports: true,
                    skipTypeImports: true
                }
            },
            ...config
        };
    }

    /**
     * 执行检查
     */
    public async check() {
        const res = await madge(this._path, this._options);
        this._madge = res;
        const cycles = res.circular();
        const dependencies = res.obj();
        const allCircularItems = _.flatten(cycles);
        this._circular = cycles.filter((cycle) => !this._filterCircularFile(cycle));
        const graph: MadgeModuleDependencyGraph = {};
        for (const file of new Set(_.flatten(this._circular))) {
            graph[file] = _.intersection(dependencies[file], allCircularItems);
        }
        // 注入 madge 取值行为
        this._madge.obj = () => graph;
        this._madge.circular = () => this._circular;
        return this;
    }

    private _filterCircularFile(circularList: string[]) {
        if (circularList.length <= 1) {
            return true;
        }
        return _.every(circularList, (item) =>
            // 基础目录在 service 或 components 目录下
            /(services|components)\//.test(item)
        );
    }

    /**
     * 循环检测方法
     */
    public circular() {
        return this._circular;
    }

    /**
     * 绘图方法
     */
    public image(imagePath: string) {
        return this._madge.image(imagePath);
    }

    public get madge () {
        return this._madge;
    }
}
