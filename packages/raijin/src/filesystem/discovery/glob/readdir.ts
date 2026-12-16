import type { Dirent } from 'node:fs'

import fs              from 'node:fs/promises'

type Callback<T> = (error: NodeJS.ErrnoException | null, entries: Array<T>) => void
type Arguments = [{ withFileTypes: true }, Callback<Dirent>] | [Callback<string>]

export const createReaddir = (shouldTraverse: (path: string) => Promise<boolean>) =>
  (path: string, ...args: Arguments): void => {
    const callback = args.length === 1 ? args[0] : args[1]
    const read = async () => {
      if (!(await shouldTraverse(path))) {
        callback(null, [])
      } else if (args.length === 1) {
        args[0](null, await fs.readdir(path))
      } else {
        args[1](null, await fs.readdir(path, args[0]))
      }
    }
    read().catch((error: NodeJS.ErrnoException) => {
      callback(error, [])
    })
  }
