# Project tests

Discovers project tests and runs them through Node's built-in test runner.

## Usage

```sh
yarn test
yarn test unit
yarn test integration
yarn test unit --target packages/app --watch
```

## Responsibilities

Files under an `integration` directory belong to the integration scenario; other matching test files belong to the unit scenario. The general command runs both. Explicit targets, project ignore patterns and the active project boundary control discovery. Watch mode uses the runner's lifecycle rather than a separate worker protocol. Test failures, discovery failures and reporter failures produce a nonzero result.

## TrueType imports

In test workers, a default import of a .ttf file returns its resolved file URL as a string. This also applies to fonts imported by dependencies and to the test stages of yarn check. Node and Yarn resolve the file before Raijin supplies the URL.

## Verification

Run from the repository root:

```sh
yarn test unit --target packages/plugins/test
```

## Project boundaries

Discovery includes ordinary project folders and declared Yarn workspaces. It skips nested Git repositories and linked worktrees unless their root is a declared workspace. The same boundary applies to names, paths, globs and --target. Git ignore rules only affect Git.

Use testIgnorePatterns in package.json to exclude tests. Rules follow gitignore syntax and order. To keep one folder under copies, use ["/copies/*", "!/copies/keep/"]. Excluding "/copies/" skips the entire directory, including its children.

Workspace searches try local targets first. A path or glob that resolves outside the workspace but inside the project uses the root manifest's testIgnorePatterns.
