import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';

const defaultModules = `modules:
  - name: base
    default: true
  - name: web
    dependencies: [base]
  - name: api
    type: service
    dependencies: [web]`;

const entry = fileURLToPath(new URL('../../../index.js', import.meta.url));

/**
 * 为每个用例准备独立的用户配置、模板缓存和工作目录
 * @param t - 测试上下文，用于登记临时目录清理操作
 */
export function createCliEnvironment(t: TestContext) {
    // 将用户配置和仓库缓存限制在用例目录内，结束后统一清理
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'nstarter-cli-'));
    t.after(() => fs.rmSync(cwd, {
        recursive: true,
        force: true
    }));
    const env: NodeJS.ProcessEnv = {
        ...process.env,
        HOME: cwd,
        USERPROFILE: cwd,
        GIT_AUTHOR_NAME: 'CLI Test',
        GIT_COMMITTER_NAME: 'CLI Test',
        GIT_AUTHOR_EMAIL: 'cli@example.invalid',
        GIT_COMMITTER_EMAIL: 'cli@example.invalid',
        npm_config_offline: 'true',
        npm_config_cache: path.join(cwd, 'npm-cache')
    };

    /**
     * 运行已构建的包入口，关闭标准输入并分别捕获两个输出流
     * @param args - 传给 CLI 子进程的命令和参数
     */
    function run(...args: string[]) {
        return spawnSync(process.execPath, [entry, ...args], {
            cwd,
            env,
            encoding: 'utf8',
            timeout: 4500
        });
    }

    /**
     * 生成含跨组和间接依赖的本地模板，返回模板根目录
     * @param repo - 本次模板所属的仓库标签，默认为 default
     * @param modules - 写入模板配置的 YAML 模块定义，默认包含间接依赖
     */
    function template(repo = 'default', modules = defaultModules) {
        const root = path.join(cwd, '.nstarter', 'repos', repo, 'templates', 'demo');
        fs.mkdirSync(path.join(root, '.ns_template'), {
            recursive: true
        });
        fs.writeFileSync(path.join(root, '.ns_template/module.conf.yml'), 'module_types:\n  - name: service\n' + modules);
        fs.writeFileSync(path.join(root, 'package.json'), '{}');
        fs.writeFileSync(path.join(root, 'main.ts'), '//#module base\nexport const base = true;\n//#endmodule base\n');
        return root;
    }
    return {
        cwd,
        env,
        run,
        template
    };
}
