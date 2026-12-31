import { execFile }  from 'node:child_process'
import { promisify } from 'node:util'

const execute = promisify(execFile)
const gitLocalVariables = (await execute('git', ['rev-parse', '--local-env-vars'])).stdout
  .trim()
  .split('\n')

export const git = async (args: Array<string>, cwd: string) => {
  const environment = { ...process.env }

  for (const name of gitLocalVariables) Reflect.deleteProperty(environment, name)

  return execute('git', args, { cwd, env: environment })
}

export const withLocalHooks = async (run: () => Promise<void>): Promise<void> => {
  const names = [...gitLocalVariables, 'CI', 'GITHUB_ACTIONS', 'HUSKY']
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]))

  for (const name of names) Reflect.deleteProperty(process.env, name)

  try {
    await run()
  } finally {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) Reflect.deleteProperty(process.env, name)
      else process.env[name] = value
    }
  }
}
