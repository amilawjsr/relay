import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn as start, execFile } from 'node:child_process'
import { promisify } from 'node:util'

export const win = process.platform === 'win32',
  mac = process.platform === 'darwin'
const home = os.homedir()
export const data =
  process.env.RELAY_DATA ||
  (mac
    ? home + '/Library/Application Support/Relay'
    : win
      ? path.join(process.env.LOCALAPPDATA, 'Relay')
      : home + '/.local/share/relay')
process.env.PATH =
  process.env.RELAY_BIN_PATH ||
  [
    data,
    path.join(data, 'Release'),
    home + '/.local/bin',
    home + '/.antigravity/bin',
    ...(mac
      ? [
          '/opt/homebrew/bin',
          '/usr/local/bin',
          '/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS',
        ]
      : []),
    process.env.PATH,
  ].join(path.delimiter)

// Spawn an executable or a known npm entry directly. Never send task text to cmd.exe.
export function binary(name, args = []) {
  if (path.isAbsolute(name)) return [name, args]
  for (const d of process.env.PATH.split(path.delimiter)) {
    if (!path.isAbsolute(d)) continue
    const file = path.join(d, win ? name + '.exe' : name)
    try {
      fs.accessSync(file, fs.constants.X_OK)
      if (fs.statSync(file).isFile()) return [file, args]
    } catch {}
    if (win) {
      const pkg = {
        codex: '@openai/codex/bin/codex.js',
        claude: '@anthropic-ai/claude-code/cli.js',
      }[name]
      if (pkg) {
        const script = path.join(d, 'node_modules', pkg)
        if (fs.existsSync(script)) return [process.execPath, [script, ...args]]
      }
    }
  }
}
export const which = (name) => !!binary(name)
export function spawn(name, args, opts) {
  const [bin, argv] = binary(name, args) || [
    path.join(data, 'missing-' + name),
    args,
  ]
  return start(bin, argv, { windowsHide: true, ...opts })
}
export async function runFile(name, args, opts) {
  const resolved = binary(name, args)
  if (!resolved) throw Error(name + ' is unavailable')
  return promisify(execFile)(...resolved, { windowsHide: true, ...opts })
}
export function launch(file, args = [], cwd) {
  const p = start(file, args, { stdio: 'ignore', detached: true, cwd })
  return new Promise((resolve, reject) => {
    p.once('error', reject)
    p.once('spawn', () => {
      p.unref()
      resolve()
    })
  })
}
export const browse = (url) =>
  win
    ? launch('rundll32.exe', ['url.dll,FileProtocolHandler', url])
    : launch(mac ? 'open' : 'xdg-open', [url])
