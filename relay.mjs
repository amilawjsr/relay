#!/usr/bin/env node
import readline from 'node:readline'
import { browse } from './platform.mjs'
import { spawn } from 'node:child_process'
import { stripVTControlCharacters as strip } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import path from 'node:path'
const origin = 'http://127.0.0.1:' + Number(process.env.RELAY_PORT || 4783)
async function connect() {
  const res = await fetch(origin, { redirect: 'error' })
  const key = (await res.text()).match(
    /name="token" content="([a-f0-9-]+)"/,
  )?.[1]
  if (!key) throw Error('Relay is not listening on this port.')
  return key
}
let server,
  key,
  selected,
  project,
  state,
  team,
  watching = false,
  previous = []
try {
  key = await connect()
} catch {
  server = spawn(process.execPath, [import.meta.dirname + '/server.mjs'], {
    stdio: 'ignore',
  })
  for (let i = 0; i < 50 && !key; i++) {
    await delay(200)
    try {
      key = await connect()
    } catch {}
  }
  if (!key) throw Error('Could not start Relay.')
}
async function api(route, data = {}) {
  const res = await fetch(origin + '/' + route, {
    method: 'POST',
    headers: { origin, 'x-relay': key },
    body: JSON.stringify(data),
    redirect: 'error',
  })
  const j = await res.json()
  if (j.error) throw Error(j.error)
  return j.value
}
await refresh()
const line = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  prompt: 'relay › ',
})
const clean = (s) =>
  strip(String(s)).replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '')
function say(s) {
  if (line.terminal)
    (readline.clearLine(process.stdout, 0),
      readline.cursorTo(process.stdout, 0))
  console.log(clean(s))
  if (line.terminal) line.prompt(true)
}
function setup() {
  team = structuredClone(state.teams[project] || state.defaults)
  const describe = (p) =>
    state.agents[p.agent].name + ' / ' + (p.model || 'default')
  say(
    'Project  ' +
      (project || 'Choose one with /project PATH') +
      '\nOrchestrator  ' +
      describe(team.lead) +
      '  ·  ' +
      team.limit +
      ' delegations max\n' +
      team.people
        .map(
          (p, i) =>
            i +
            1 +
            '  ' +
            p.name +
            '  →  ' +
            describe(p) +
            (p.enabled ? '' : ' (disabled)'),
        )
        .join('\n'),
  )
}
async function refresh() {
  state = await api('state')
}
let choice
async function follow() {
  if (!selected || !watching) return
  const id = selected,
    r = await api('detail', { id })
  if (selected !== id) return
  const events = r.events || []
  const last = previous.at(-1)
  const offset = last
    ? events.findLastIndex(
        (e) =>
          e.time === last.time && e.text === last.text && e.step === last.step,
      ) + 1
    : 0
  for (const e of events.slice(offset)) {
    const s = r.steps[e.step]
    say(
      new Date(e.time).toLocaleTimeString() +
        '  ' +
        (s?.persona || s?.role || 'Relay') +
        ' · ' +
        e.kind +
        '\n' +
        e.text,
    )
  }
  previous = events
  if (r.choice && choice?.ticket !== r.choice.ticket)
    say(
      r.choice.options
        .map(
          (o, i) =>
            '/switch ' +
            (i + 1) +
            '  ' +
            o.name +
            ' · ' +
            (o.left == null ? 'quota unknown' : o.left + '% left'),
        )
        .join('\n') +
        '\nApplies to this role for this run only. /stop to cancel.',
    )
  choice = r.choice
  if (r.status !== 'Running') {
    watching = false
    say(
      r.status +
        '  ' +
        r.id +
        '\n' +
        (r.outcome || r.steps.at(-1)?.error || r.steps.at(-1)?.output || '') +
        '\n' +
        (r.entries.length
          ? 'Open with /preview 1  ·  ' + r.entries.join('  ')
          : 'Use /view for the full run.'),
    )
  }
}
async function select(id) {
  selected = id
  watching = true
  previous = []
  await follow()
}
const help =
  'Type a goal to start. Use /guide TEXT during a run. /next TEXT queues a follow-up. /queue lists pending turns.\n/project PATH   /team   /harnesses   /lead H [MODEL]   /assign PERSONA H [MODEL]\n/runs   /watch NUMBER   /view   /preview NUMBER   /switch NUMBER   /stop   /quit\nH is a harness number from /harnesses. Use /team for persona numbers.'
async function command(raw) {
  const input = raw.trim()
  if (!input) return
  const [cmd, ...parts] = input.split(/\s+/),
    arg = input.slice(cmd.length).trim()
  if (cmd === '/switch') {
    const agent = choice?.options[Number(arg) - 1]?.agent
    if (!agent) throw Error('Choose a listed harness number')
    return api('resolve', { id: selected, ticket: choice.ticket, agent })
  }
  if (cmd === '/help') return say(help)
  if (cmd === '/quit') return line.close()
  if (cmd === '/project') {
    project = (await api('folder', { cwd: path.resolve(arg) })).cwd
    await refresh()
    return setup()
  }
  if (cmd === '/team') {
    await refresh()
    return setup()
  }
  if (cmd === '/harnesses') {
    await refresh()
    return say(
      Object.values(state.agents)
        .map(
          (a, i) =>
            i + 1 + '  ' + a.name + '  ' + (a.ready ? 'ready' : 'offline'),
        )
        .join('\n'),
    )
  }
  if (cmd === '/lead' || cmd === '/assign') {
    const next = structuredClone(team)
    const p =
      cmd === '/lead' ? next.lead : next.people[Number(parts.shift()) - 1]
    const k = Object.keys(state.agents)[Number(parts.shift()) - 1]
    if (!p || !state.agents[k]?.ready)
      throw Error('Check /team and /harnesses for valid numbers.')
    p.agent = k
    p.model = parts.join(' ')
    await api('team', { cwd: project, team: next })
    await refresh()
    return setup()
  }
  if (cmd === '/runs') {
    await refresh()
    return say(
      state.runs
        .slice(0, 20)
        .map((r, i) => i + 1 + '  ' + r.status + '  ' + r.goal.slice(0, 90))
        .join('\n') || 'No runs yet.',
    )
  }
  if (cmd === '/watch') {
    await refresh()
    const r = state.runs[Number(arg || 1) - 1]
    if (!r) throw Error('Unknown run')
    return select(r.id)
  }
  if (cmd === '/view')
    return browse(origin + (selected ? '#run=' + selected : ''))
  if (cmd === '/queue') {
    await refresh()
    return say(
      state.queue
        .map(
          (q) =>
            new Date(q.at).toLocaleString() +
            ' ' +
            (q.paused || 'Queued') +
            ' · ' +
            q.goal,
        )
        .join('\n') || 'Queue is empty.',
    )
  }
  if (cmd === '/next') {
    if (!selected) throw Error('Select a conversation with /watch first.')
    await api('enqueue', { id: selected, text: arg })
    return say('Follow-up accepted. See /queue or /runs.')
  }
  if (cmd === '/guide' || cmd === '/stop') {
    await api(cmd.slice(1), { id: selected, text: arg })
    return say('Requested ' + cmd)
  }
  if (cmd === '/preview') {
    const r = await api('detail', { id: selected }),
      file = r.entries[Number(arg || 1) - 1]
    if (!file) throw Error('No HTML preview at this index.')
    const url = await api('preview', { id: selected, file })
    say(url)
    return browse(url)
  }
  if (cmd.startsWith('/')) throw Error(help)
  if (!project) throw Error('Select a project with /project PATH')
  const r = await api('run', {
    goal: input,
    cwd: project,
    team,
    pr: input.match(/\b(?:pr|pull request)\s*#?(\d+)/i)?.[1],
  })
  await select(r.id)
}
line.on('close', () => {
  if (server) server.unref()
})
project = state.folders[0]
say('RELAY   ' + origin + '\n' + help)
setup()
if (state.runs.length) {
  selected = state.runs[0].id
  watching = state.runs[0].status === 'Running'
}
let pending = false
const timer = setInterval(async () => {
  if (pending || !watching) return
  pending = true
  try {
    await follow()
  } catch (e) {
    watching = false
    say(e.message)
  } finally {
    pending = false
  }
}, 950)
timer.unref()
for await (const input of line) {
  try {
    await command(input)
  } catch (e) {
    say(e.message)
  }
  if (line.terminal) line.prompt()
}
