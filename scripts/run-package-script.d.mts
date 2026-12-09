type ScriptMap = Record<string, string>

type ScriptSpawn = (
  command: string,
  args: Array<string>,
  options: {
    cwd: string
    env: NodeJS.ProcessEnv
    stdio: 'inherit'
  },
) => {
  error?: Error
  status: number | null
}

export function getLifecycleScriptNames(
  scriptName: string,
  scriptMap?: ScriptMap,
): Array<string>

export function parseRunnerArgs(
  inputArgs: Array<string>,
):
  | { extraArgs: []; mode: 'list'; scriptName: null }
  | { extraArgs: Array<string>; mode: 'run'; scriptName: string | null }

export function runPackageScript(
  scriptName: string,
  extraArgs?: Array<string>,
  options?: {
    env?: NodeJS.ProcessEnv
    scriptMap?: ScriptMap
    spawn?: ScriptSpawn
  },
): {
  error?: Error
  status: number
}
