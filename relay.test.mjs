import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import os from 'node:os'
import fs from 'node:fs'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { once } from 'node:events'
import { decision, defaults, requestedTeam } from './orchestrate.mjs'
import { capacity, choiceFor } from './capacity.mjs'
const agents = {
  codex: { name: 'Codex', ready: true, limits: [{ left: 0, label: 'Weekly' }] },
  claude: { name: 'Claude', ready: true, limits: [] },
  ChatGPT: { name: 'ChatGPT', desktop: true, ready: true },
  agy: {
    name: 'Antigravity',
    ready: true,
    limits: [
      { left: 40, group: 'Gemini Models' },
      { left: 2, group: 'Claude and GPT models' },
      { left: 0, reset: 1 },
    ],
  },
}
test('capacity respects pools, expiry and write capabilities', () => {
  assert.equal(capacity(agents.agy, 'claude').left, 2)
  assert.equal(capacity(agents.agy).left, 40)
  const choice = choiceFor({ agent: 'codex', role: 'Build' }, agents)
  assert.deepEqual(
    choice.options.map((o) => o.agent),
    ['agy', 'claude'],
  )
  assert.equal(choiceFor({ agent: 'claude' }, agents), undefined)
})
test('spoken requests add temporary personas and preserve the delegation bound', () => {
  const base = defaults(agents)
  const team = requestedTeam(base, 'Ask ChatGPT to review the concept.', agents)
  assert.equal(team.people.length, base.people.length + 1)
  const raw = JSON.stringify({
    action: 'delegate',
    id: team.people.length,
    task: 'Review',
  })
  const r = { team, steps: [] }
  assert.equal(decision(raw, r, agents).worker.agent, 'ChatGPT')
  team.people.at(-1).enabled = false
  assert.throws(() => decision(raw, r, agents))
  team.people.at(-1).enabled = true
  r.steps = Array(team.limit).fill({ role: 'Test' })
  assert.throws(() => decision(raw, r, agents))
})
test(
  'isolated server pauses twice, resumes, previews the result and cancels',
  { timeout: 30000 },
  async (t) => {
    const dir = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), 'relay-')),
    )
    const project = path.join(dir, 'project')
    fs.mkdirSync(project)
    const port = 20000 + Math.floor(Math.random() * 18000)
    const origin = 'http://127.0.0.1:' + port
    const script = `
const fs=require('node:fs')
const output=v=>console.log(JSON.stringify(v))
if(process.argv.includes('app-server')){
 output({id:2,result:{rateLimits:{primary:{usedPercent:95,windowDurationMins:300}}}})
}else if(process.argv.includes('auth')) output({loggedIn:true})
else{
 const prompt=fs.readFileSync(0,'utf8')
 const lead=prompt.includes('Make one decision')
 if(prompt.includes('Quota trial') && process.argv.includes('exec')){
   output({type:'turn.failed',error:{message:'rate limit exceeded'}})
   process.exitCode=1
   return
 }
 let result='Ready'
 if(lead)result=JSON.stringify(prompt.includes('"result":"Ready"')?{action:'finish',outcome:'Complete'}:{action:'delegate',id:1,task:'Build page'})
 else fs.writeFileSync('index.html','<h1>Ready</h1>')
 output({type:'result',result,usage:{input_tokens:10,output_tokens:5}})
}`
    for (const [name, entry] of [
      ['codex', '@openai/codex/bin/codex.js'],
      ['claude', '@anthropic-ai/claude-code/cli.js'],
    ]) {
      const file =
        process.platform === 'win32'
          ? path.join(dir, 'node_modules', entry)
          : path.join(dir, name)
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, '#!' + process.execPath + '\n' + script, {
        mode: 0o755,
      })
    }
    const server = spawn(process.execPath, ['server.mjs'], {
      cwd: import.meta.dirname,
      env: {
        ...process.env,
        RELAY_DATA: dir,
        RELAY_NO_DESKTOP: '1',
        RELAY_PORT: String(port),
        RELAY_BIN_PATH: dir,
      },
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    t.after(async () => {
      if (server.exitCode === null && server.signalCode === null) {
        const ended = once(server, 'exit')
        server.kill()
        await ended
      }
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
    })
    await once(server.stdout, 'data')
    const token = (await (await fetch(origin)).text()).match(
      /name="token" content="([^"]+)"/,
    )[1]
    const api = async (route, data = {}) => {
      const j = await (
        await fetch(origin + '/' + route, {
          method: 'POST',
          headers: { origin, 'x-relay': token },
          body: JSON.stringify(data),
        })
      ).json()
      if (j.error) throw Error(j.error)
      return j.value
    }
    const cwd = (await api('folder', { cwd: project })).cwd
    const state = await api('state')
    assert.equal(state.agents.codex.limits[0].left, 5)
    let run = await api('run', { cwd, goal: 'Make a page' })
    const until = async (f) => {
      for (let i = 0; i < 140; i++) {
        const r = await api('detail', run)
        if (f(r)) return r
        if (r.status !== 'Running') throw Error(JSON.stringify(r.steps))
        await delay(50)
      }
      throw Error('Timed out')
    }
    for (const role of ['Orchestrator', 'Builder']) {
      const { choice } = await until((r) => r.choice)
      assert.equal(choice.role, role)
      assert.equal(fs.existsSync(path.join(cwd, 'index.html')), false)
      await assert.rejects(
        api('resolve', { ...run, agent: 'claude', ticket: 'stale' }),
      )
      await api('resolve', { ...run, agent: 'claude', ticket: choice.ticket })
    }
    const r = await until((r) => r.status === 'Done')
    assert.equal(r.outcome, 'Complete')
    assert.deepEqual(
      r.steps.map((s) => s.tokens),
      [15, 15, 15],
    )
    assert.equal((await api('state')).teams[cwd].lead.agent, 'codex')
    const url = await api('preview', { ...run, file: 'index.html' })
    assert.equal(await (await fetch(url)).text(), '<h1>Ready</h1>')
    await assert.rejects(api('inspect', { ...run, file: '../secrets' }))
    run = await api('run', { cwd, goal: 'Quota trial' })
    const initial = await until((r) => r.choice)
    await assert.rejects(api('shutdown'), /Finish active work/)
    await api('resolve', {
      ...run,
      agent: 'codex',
      ticket: initial.choice.ticket,
    })
    const retry = await until((r) => r.choice && r.steps.length === 2)
    assert.match(retry.choice.reason, /rate limit/)
    assert.equal(retry.steps[0].status, 'Failed')
    await api('resolve', {
      ...run,
      agent: 'claude',
      ticket: retry.choice.ticket,
    })
    const handoff = await until((r) => r.choice?.role === 'Builder')
    await api('resolve', {
      ...run,
      agent: 'claude',
      ticket: handoff.choice.ticket,
    })
    assert.equal((await until((r) => r.status === 'Done')).outcome, 'Complete')
    const second = await api('run', { cwd, goal: 'Stop me' })
    await api('stop', second)
    await delay(150)
    assert.equal((await api('detail', second)).status, 'Stopped')
  },
)
