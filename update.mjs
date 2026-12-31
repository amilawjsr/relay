import { execFileSync } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import { existsSync, realpathSync } from 'node:fs'
const cwd = import.meta.dirname
const git = (...args) =>
  execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    timeout: 90000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  }).trim()

export async function update(address) {
  const origin = git('remote', 'get-url', 'origin')
  if (
    !/^(https:\/\/github\.com\/|git@github\.com:)amilawjsr\/relay(?:\.git)?$/i.test(
      origin,
    )
  )
    throw Error('Expected the official Relay checkout.')
  if (
    git('branch', '--show-current') !== 'main' ||
    git('status', '--porcelain')
  )
    throw Error(
      'Update needs a clean main branch. Your files were left intact.',
    )
  console.log('Checking GitHub for Relay updates…')
  git('fetch', '--quiet', 'origin', 'main')
  const before = git('rev-parse', 'HEAD'),
    after = git('rev-parse', 'FETCH_HEAD')
  git('merge-base', '--is-ancestor', before, after)
  let page
  try {
    page = await fetch(address, {
      redirect: 'error',
      signal: AbortSignal.timeout(2000),
    })
  } catch (e) {
    if (e.cause?.code !== 'ECONNREFUSED') throw e
  }
  if (page) {
    const key = (await page.text()).match(
      /name="token" content="([a-f0-9-]+)"/,
    )?.[1]
    if (!key) throw Error('Another application is using the Relay port.')
    const identity = await fetch(address + 'instance', {
      method: 'POST',
      redirect: 'error',
      headers: { origin: new URL(address).origin, 'x-relay': key },
      body: '{}',
    })
    if (
      identity.ok &&
      (await identity.json()).value?.root !== realpathSync(cwd)
    )
      throw Error('Another Relay checkout owns this port.')
    const res = await fetch(address + 'shutdown', {
      method: 'POST',
      redirect: 'error',
      headers: { origin: new URL(address).origin, 'x-relay': key },
      body: '{}',
    })
    if (!res.ok) throw Error((await res.json()).error)
    await sleep(700)
  }
  try {
    git('merge', '--ff-only', after)
    console.log(
      'Relay ' +
        after.slice(0, 8) +
        (before === after ? ' is current.' : ' installed.'),
    )
    if (
      process.platform === 'darwin' &&
      existsSync(cwd + '/Relay Bridge.app') &&
      git(
        'diff',
        '--name-only',
        before,
        after,
        '--',
        'Desktop.swift',
        'build-bridge.sh',
      )
    ) {
      execFileSync('./build-bridge.sh', [], { cwd, stdio: 'inherit' })
      console.log(
        'Relay Bridge was rebuilt. Check Accessibility before using desktop chats.',
      )
    }
  } finally {
    execFileSync(process.execPath, ['launch.mjs'], {
      cwd,
      stdio: 'inherit',
      env: { ...process.env, RELAY_NO_OPEN: '1' },
    })
  }
  console.log('Reload any open Relay tab.')
}
