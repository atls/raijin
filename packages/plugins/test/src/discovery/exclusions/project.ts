import type { Config }         from './config.js'

import { readFile }            from 'node:fs/promises'
import { realpath }            from 'node:fs/promises'
import { basename }            from 'node:path'
import { dirname }             from 'node:path'
import { isAbsolute }          from 'node:path'
import { join }                from 'node:path'
import { relative }            from 'node:path'
import { resolve }             from 'node:path'
import { sep }                 from 'node:path'

import ignorer                 from 'ignore'

import { isExistingLocation }  from '../target/probe.js'
import { isUnexpectedFailure } from '../target/probe.js'
import { probePath }           from '../target/probe.js'

const contains = (base: string, path: string): boolean => {
  const name = relative(base, path)
  return name !== '..' && !name.startsWith(`..${sep}`) && !isAbsolute(name)
}

const readRules = async (directory: string) => {
  const content = await readFile(join(directory, 'package.json'), 'utf8')
  const { testIgnorePatterns = [] } = JSON.parse(content) as Config
  return ignorer.default().add(testIgnorePatterns)
}

export const createProjectFilter = async (
  cwd: string,
  rootCwd: string,
  workspaceCwds: ReadonlyArray<string>
) => {
  const local = await readRules(cwd)
  const root = await realpath(rootCwd)
  const workspaces = new Set([cwd, ...workspaceCwds])
  const directories = new Map<string, Promise<boolean>>()
  let rootRules: ReturnType<typeof readRules> | undefined

  const ignored = async (path: string, directory: boolean) => {
    const base = contains(cwd, path) ? cwd : rootCwd
    const name = relative(base, path).split(sep).join('/')
    if (!name) return false
    const rules = base === cwd ? local : await (rootRules ??= readRules(rootCwd))
    return rules.ignores(directory ? `${name}/` : name)
  }

  const shouldTraverse = async (directory: string): Promise<boolean> => {
    const path = resolve(directory)
    if (path === rootCwd || path === cwd) return true
    if (!contains(rootCwd, path) || basename(path) === '.git') return false
    const cached = directories.get(path)
    if (cached) return cached

    const check = async (): Promise<boolean> => {
      if (!(await shouldTraverse(dirname(path))) || (await ignored(path, true))) return false
      if (!workspaces.has(path)) {
        const marker = await probePath(join(path, '.git'))
        if (isExistingLocation(marker)) return false
        if (isUnexpectedFailure(marker)) throw marker.error
      }
      const resolved = await realpath(path)
      if (!contains(root, resolved)) return false
      const canonical = join(rootCwd, relative(root, resolved))
      if (relative(canonical, path) === '') return true
      if (contains(canonical, path)) return false
      return shouldTraverse(canonical)
    }

    const result = check()
    directories.set(path, result)
    return result
  }

  const includeFile = async (path: string): Promise<boolean> => {
    if (!(await shouldTraverse(dirname(path))) || (await ignored(path, false))) return false
    const resolved = await realpath(path)
    if (!contains(root, resolved)) return false
    const canonical = join(rootCwd, relative(root, resolved))
    return (
      canonical === path ||
      ((await shouldTraverse(dirname(canonical))) && !(await ignored(canonical, false)))
    )
  }

  return { shouldTraverse, includeFile }
}
