# nstarter CLI guide

`nstarter guide` prints the English guide by default. Use `nstarter guide --lang zh-cn` for Simplified Chinese. Both work offline from any directory. Use `nstarter --version` for the installed version, `nstarter --help` for commands, and `nstarter <command> --help` for options. Relative project paths resolve from the current working directory.

## Discover templates and validate modules

The built-in repository tag is `default`. Run `nstarter update default` to clone it on first use or check an existing cache for updates. Its default source is the [public nstarter template repository](https://github.com/jiandaoyun/nstarter-templates).

1. Prepare the cache. The first clone of the public repository requires Git and network access.
2. List cached templates and choose a repository tag and template name from `items`. If the list is empty, check the repository tag and the diagnostics from `update`.
3. Inspect the selected template for its modules and default selection. Replace `<template>` in the examples with a name from `items`, and `<module>` with a name from the selected template’s `modules`. Pass the complete set when validating a custom selection.

```bash
nstarter update default

nstarter get templates \
    --repo default \
    --format json

nstarter get template \
    "<template>" \
    --repo default \
    --format json
```

| Query option | Applies to | Behavior |
| --- | --- | --- |
| `--repo <tag>` | List and detail | Restricts the search to one repository. By default, the list covers all configured repositories and detail uses `default`. |
| `--module <name>` | Detail | Repeat to validate a selection and its dependencies. |
| `--no-modules` | Detail | Validates an empty selection. Mutually exclusive with `--module`. |

| JSON field | Returned for | Meaning |
| --- | --- | --- |
| `items` | List | Repository tag and template name for each match. An empty cache returns an empty array. |
| `modules` | Detail | Name, label, type and direct dependencies of each module. |
| `defaultModules` | Detail | Module names selected by default. |
| `selectedModules` | Valid explicit selection | Module names in the requested selection. |
| `error.missingModules` | Incomplete selection | All missing dependencies, including transitive ones. |

To validate a specific selection before deployment, use the names returned by the template detail query. Repeat `--module` for each selected module and its dependencies.

```bash
nstarter get template "<template>" \
    --module "<module>" \
    --format json
```

For a custom repository, register its Git URL with `nstarter config set repo.team <url>`. Run `nstarter get templates --repo team --format json` to confirm the tag is recognized. An empty `items` array is expected before the first clone. Run `nstarter update team`, then repeat the query and use the same tag for detail and deployment. Configure Git credentials in advance if the repository is private.

## Deploy a project

Configure a Git commit identity and choose an empty or new target directory. For automation, pass `--non-interactive` and choose `--install` or `--no-install`. Deployment reuses the cache or clones the configured repository if the cache is missing. Installing npm dependencies may require network access.

```bash
nstarter deploy \
    ./demo \
    --name demo \
    --template "<template>" \
    --non-interactive \
    --no-install \
    --format json
```

| Input | Purpose | When omitted in the wizard | When omitted with `--non-interactive` |
| --- | --- | --- | --- |
| `target` | Target directory, absolute or relative | Prompts with a suggested path | Error |
| `--name <name>` | npm project name | Prompts for a name | Error |
| `--repo <tag>` | Template repository | Uses `default` with an explicit template, otherwise selects from configured repositories | Uses `default` |
| `--template <name>` | Template in the repository | Lists available templates | Error |
| `--module <name>` / `--no-modules` | Complete selection or an empty set | Shows available modules with template defaults preselected | Uses template defaults |
| `--install` / `--no-install` | Install or skip npm dependencies | Prompts for the installation choice | Error |

The deployment result includes these fields.

- `status` is `deployed` when the project was created or `cancelled` when the user declined.
- `git: "committed"` means the initial commit exists.
- `install` is `installed` or `skipped`.

> [!NOTE]
>
> - With `--format json`, `get`, `deploy`, `upgrade` and `add module` write one JSON object to stdout and diagnostics to stderr.
> - Exit code `0` means the command completed. Check `status` to distinguish deployment from cancellation.
> - Exit code `2` indicates invalid input or an unmet precondition. Use `error.code` and `error.message` to correct the request.
> - Exit code `1` indicates an execution failure. If `error.stage` is `git`, the project files exist. Correct the Git problem and commit in the target directory.
> - If `error.stage` is `install`, the initial commit exists. Retry `npm install` in the target directory.

The deployment above returns `status: "deployed"` and `install: "skipped"` on success. If you receive `error.code: "UNKNOWN_TEMPLATE"`, list the repository's templates again and retry with a returned name.

## Add modules to an existing project

Use `get template <name>` to inspect the cached template. List one or more module names after `add module`. Use `--target` to select an existing project. It defaults to the current directory. For the existing project at `./demo`, select the applicable template and a module the project still needs. After review, omit `--dry-run` to create the independent files.

```bash
nstarter add module "<module>" \
    --target ./demo \
    --template "<template>" \
    --non-interactive \
    --dry-run \
    --format json
```

| JSON field | What to check |
| --- | --- |
| `template`, `target` | Resolve paths against the local `template.directory` and target root. In another environment, use the source, path and revision. For a modified cache, use its matching snapshot. |
| `files`, `conflicts` | Inspect planned or created files. Conflicts identify the specific path and reason. An existing file blocks the addition even when its content matches. |
| `review` | Locate shared code by path, module marker, line range and alternative branch. Follow the `key` array for manifest and configuration entries. Short scalar values are included. Read nested objects and multiline scripts at their locations. |

> [!NOTE]
>
> - The target requires a valid `package.json` and existing parent directories. A preflight conflict exits with code 2 before writing any project files. A write failure exits with code 1. Check the status of each file for partial completion.
> - Module dependencies are reported from the current template. Verify the actual local implementation before integrating registration code, changing configuration or installing packages.

## Upgrade dependency declarations

Use a locally cached template. Supply `--template` for a project without a template record. Each explicit option overrides its field in `.nstarter/project.json`. The repository defaults to `default` and the target defaults to the current directory.

```bash
nstarter upgrade \
    ./demo \
    --template "<template>" \
    --dry-run \
    --format json

nstarter upgrade \
    ./demo \
    --template "<template>" \
    --format json \
    --output ./upgrade-report.json
```

| Result | How to use it |
| --- | --- |
| Text stdout | The default summary shows up to three changed packages. Use `--output` for the complete text report. |
| JSON stdout | Read a single schema version 1 report. With `--output`, read the receipt's `status`, `updated` count and `output` path, then open the full report there. The parent directory must exist. |
| `dependencies` | Inspect `section`, `name`, `before`, `templateSpec` and `after`. Review `updated` entries and the reasons for `skipped` entries. Target-only packages stay in place and template-only packages are listed for reference. |
| `template` | Locate upstream using `source`, `path` and `revision`. If the revision is unavailable, use the accompanying `warning` to assess the local cache. |

> [!NOTE]
>
> - Default alignment preserves the project's exact, caret or tilde style for plain versions. Comparator ranges from the template are copied in full. Unsupported declarations are skipped. Use `--strict` to adopt the template's complete specification for every shared package.
> - Exit code `0` covers `planned`, `applied` and `unchanged`. A preview leaves the manifest intact. An unchanged run also preserves its modification time.
> - On an upgrade failure, inspect `error.code` and `error.message`. For `REPORT_WRITE_FAILED`, `error.applied` and `error.path` identify changes already made and the failed destination.

After an upgrade, review the project's `package.json` diff, package changelogs and affected call sites. Check the template's `.ns_template/CHANGELOG.md` when available, update the lockfile, then build and test the project.

## Repository maintenance

| Command | Effect |
| --- | --- |
| `config set repo.<tag> <url>` | Saves a repository URL in the user's `.nstarter/config.json`. |
| `update [repo]` | Clones or updates the Git repository cache under `~/.nstarter/repos/`. |
| `clean [repo]` | Clears the local cache for the tag. Omitting the tag clears all repository caches. |
| `remove <repo>` | Removes the repository configuration and clears its cache. |
