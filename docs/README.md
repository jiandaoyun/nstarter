# Website

This website is built using [Docusaurus](https://docusaurus.io/), a modern static website generator.

### Installation

```
$ yarn
```

### Local Development

```
$ yarn start
```

This command starts a local development server and opens up a browser window. Most changes are reflected live without having to restart the server.

### Build

```
$ yarn build
```

This command generates static content into the `build` directory and can be served using any static contents hosting service.

### 发布到 GitHub Pages

[Docs 工作流](../.github/workflows/docs.yml) 在 Ubuntu 24.04 LTS 上使用最新 Node.js LTS 构建站点。

- 向 `master` 提交涉及 `docs/` 或工作流文件的 PR 时，GitHub Actions 运行文档构建检查。
- 将这些变更推送到 `master` 后，构建成功会自动发布 `docs/build/`。需要重新发布时，在 **Actions → Docs → Run workflow** 中选择 `master`。

首次切换时按以下顺序配置站点：

1. 在仓库 **Settings → Pages → Build and deployment** 将 **Source** 设为 **GitHub Actions**，在 `master` 上完成首次部署。
2. 在 **Custom domain** 填写 `nstarter-docs.jdydevelop.com` 并保存。Docusaurus 使用该域名作为 `url`，`baseUrl` 为 `/`。
3. 在 `jdydevelop.com` 的 DNS 控制台，将 `nstarter-docs` 的 CNAME 目标改为 `jiandaoyun.github.io`。
4. 等 GitHub Pages 签发证书后，启用 **Enforce HTTPS**，验证[站点首页](https://nstarter-docs.jdydevelop.com/)和[变更记录](https://nstarter-docs.jdydevelop.com/changes/changelog/)。
