import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs'
import os from 'node:os'
const base = os.homedir() + '/Library/Application Support/Relay/'
export async function bridge(job, signal) {
  // Electron can expose an incomplete accessibility tree while activating.
  // Only retry errors emitted before the first keystroke. Never resend a submitted turn.
  for (let attempt = 0; ; attempt++) {
    try {
      return await invoke(job, signal)
    } catch (error) {
      if (
        signal?.aborted ||
        attempt >= 2 ||
        !['send', 'pair'].includes(job.op) ||
        !/^(No active |Cannot verify the paired |Expected one chat composer .*Found 0\.)/.test(
          error.message,
        )
      )
        throw error
      await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)))
    }
  }
}
async function invoke(job, signal) {
  const key = randomUUID(),
    request = base + key + '.request',
    result = base + key + '.result'
  try {
    if (['send', 'pair'].includes(job.op)) {
      if (!['Grok Bot', 'ChatGPT'].includes(job.name))
        throw Error('Unknown desktop app')
      await promisify(execFile)('/usr/bin/open', ['-a', job.name], { signal })
      await new Promise((resolve) => setTimeout(resolve, 1400))
    }
    fs.writeFileSync(request, JSON.stringify(job), { mode: 0o600, flag: 'wx' })
    await promisify(execFile)(
      '/usr/bin/open',
      [
        '-n',
        '-g',
        '-W',
        import.meta.dirname + '/Relay Bridge.app',
        '--args',
        key,
      ],
      { timeout: 960000, signal },
    )
    if (!fs.existsSync(result))
      throw Error(
        'Relay Bridge did not return a response. Check Accessibility permission.',
      )
    const response = JSON.parse(fs.readFileSync(result, 'utf8'))
    if (response.error) throw Error(response.error)
    return response
  } finally {
    fs.rmSync(request, { force: true })
    fs.rmSync(result, { force: true })
  }
}
