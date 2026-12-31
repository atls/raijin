import type { CommandInput }  from '@atls/raijin/commands'
import type { CommandTarget } from '@atls/raijin/commands'
import type { Project }       from '@yarnpkg/core'
import type { Workspace }     from '@yarnpkg/core'

import { stat }               from 'node:fs/promises'

import { ppath }              from '@yarnpkg/fslib'
import { UsageError }         from 'clipanion'

import { toNativePath }       from '@atls/raijin/filesystem'

export type TargetGroup = {
  readonly workspace: Workspace
  readonly input: CommandInput
  readonly directories: CommandInput
  readonly files: CommandInput
}

const findDirectoryWorkspace = (
  project: Project,
  path: CommandTarget['path']
): Workspace | null => {
  let closest: Workspace | null = null

  for (const workspace of project.workspaces) {
    if (
      ppath.contains(workspace.cwd, path) !== null &&
      (closest === null || workspace.cwd.length > closest.cwd.length)
    ) {
      closest = workspace
    }
  }

  return closest
}

export const selectTargetGroups = async (
  project: Project,
  input: CommandInput
): Promise<ReadonlyArray<TargetGroup>> => {
  const selected = new Map<
    Workspace,
    {
      all: Array<CommandTarget>
      directories: Array<CommandTarget>
      files: Array<CommandTarget>
    }
  >()

  for await (const target of input.targets) {
    if (ppath.contains(project.cwd, target.path) === null) {
      throw new UsageError(`Check target is outside the active Yarn project: ${target.request}`)
    }

    const targetStat = await stat(toNativePath(target.path))
    const directory = targetStat.isDirectory()
    const workspace = directory
      ? findDirectoryWorkspace(project, target.path)
      : project.tryWorkspaceByFilePath(target.path)

    if (!workspace) {
      throw new UsageError(`Check target is outside the active Yarn project: ${target.request}`)
    }

    const group = selected.get(workspace) ?? { all: [], directories: [], files: [] }

    if (directory) {
      group.directories.push(target)
    } else if (targetStat.isFile()) {
      group.files.push(target)
    } else {
      throw new UsageError(`Check target is not a file or directory: ${target.request}`)
    }

    group.all.push(target)
    selected.set(workspace, group)
  }

  return [...selected].map(([workspace, group]) => ({
    workspace,
    input: { ...input, cwd: workspace.cwd, targets: group.all },
    directories: { ...input, cwd: workspace.cwd, targets: group.directories },
    files: { ...input, cwd: workspace.cwd, targets: group.files },
  }))
}
