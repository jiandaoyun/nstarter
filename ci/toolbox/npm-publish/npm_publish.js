#!/usr/bin/env node
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const semver = require('semver');

/**
 * 查询目标发布标签的版本，包或标签首次发布时返回空值
 * @param pkgName - 需要查询的 npm 包名
 * @param env - 传给 npm 的环境变量，包含本次使用的发布标签
 */
const checkRegistryVersion = (pkgName, env) => {
    const cmd = `npm view ${ pkgName } version`;
    let version;
    try {
        version = execSync(cmd, {
            env,
            timeout: 5000
        }).toString().trim();
    } catch (err) {
        if (err.code === 'ETIMEDOUT') {
            throw new Error('npm registry timeout.');
        } else if (/npm error code E404/.test(err.message)) {
            return;
        } else {
            throw err;
        }
    }
    return version;
};

/**
 * 检查包的发布入口并调用 npm 发布
 * @param pkgDir - 待发布的包目录
 * @param env - 传给 npm 的发布环境变量
 * @param entry - 包声明的主入口，未声明时检查默认构建目录
 */
const publishPackage = (pkgDir, env, entry = 'dist') => {
    if (!fs.existsSync(path.join(pkgDir, entry))) {
        throw new Error(`Missing package entry [${ path.join(pkgDir, entry) }]`);
    }
    execSync('npm publish', {
        cwd: pkgDir,
        env,
        stdio: 'inherit'
    });
};


/**
 * 根据包配置检查目标标签，仅在有新版本时执行发布
 */
const runCli = () => {
    const args = process.argv.slice(2);
    const pkgDir = args[0];

    if (!pkgDir) {
        console.error('Invalid package directory.');
        process.exit(1);
    }

    const pkgPath = path.join(pkgDir, './package.json');
    const pkg = JSON.parse(
        fs.readFileSync(pkgPath, 'utf-8')
    );

    console.log('-'.repeat(30));

    const env = {
        ...process.env
    };
    if (pkg.publishConfig?.tag) {
        env.npm_config_tag = pkg.publishConfig.tag;
    }
    const regVersion = checkRegistryVersion(pkg.name, env);
    // 检查并发布新版本
    if (!regVersion || semver.gt(pkg.version, regVersion)) {
        console.log(`publish [${ pkg.name }] -> ${ pkg.version }`);
        publishPackage(pkgDir, env, pkg.main);
    } else {
        console.log(`package [${ pkg.name }] already at ${ regVersion }(>= ${ pkg.version })`);
    }
    process.exit(0);
};

if (require.main === module) {
    try {
        runCli();
    } catch (err) {
        console.error(err);
        process.exit(1);
    }
}
