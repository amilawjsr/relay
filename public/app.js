const $ = (id) => document.getElementById(id),
  esc = (v) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      (c) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;',
        })[c],
    )
const icon = (k) =>
  k === 'github'
    ? '<img src="github.svg" class="mono" width="18" height="18">'
    : '<svg ' + icons[k]
const logo = (k) =>
  '<img alt="" class="logo ' +
  (['codex', 'claude', 'agy'].includes(k) ? '' : 'mono') +
  '" src="' +
  {
    codex: 'codex-color',
    agy: 'antigravity-color',
    claude: 'claude-color',
    'Grok Bot': 'grokbot',
    'Grok Build': 'grok',
    ChatGPT: 'openai',
  }[k] +
  '.svg">'
const btn = (a, t, i = '', c = '', title = '') =>
  `<button data-a="${esc(a)}" class="${c}" title="${esc(title || t)}">${i ? icon(i) : ''}${t}</button>`
const dot = (c) => '<i class="dot ' + c + '"></i>',
  name = (f) => f?.split(/[\\/]/).pop() || 'New project'
const date = (t) =>
  new Date(t).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
const status = (s) =>
  `<span class="tag ${s === 'Done' ? 'green' : s === 'Failed' ? 'red' : s === 'Running' ? 'purple' : 'muted'}">${dot('')}${s}</span>`
const fields = (id, opts, val, img = '', css = '') =>
  `<div class="select ${css}">${img}<select id="${id}" aria-label="${id}">${opts.map(([k, t, d]) => `<option value="${esc(k)}" ${k === val ? 'selected' : ''} ${d ? 'disabled' : ''}>${esc(t)}</option>`).join('')}</select>${icon('chevron-down')}</div>`
const modal = $('dialog'),
  page = $('page')
let state,
  view = 'Workspace',
  cwd = '',
  goal = '',
  pr = '',
  cur,
  repo,
  toastTimer,
  record,
  transcribing = false,
  waiting = false,
  version = 0
async function api(action, data = {}) {
  const r = await fetch('/' + action, {
    method: 'POST',
    headers: { 'X-Relay': document.querySelector('meta[name=token]').content },
    body: action === 'voice' ? data : JSON.stringify(data),
  })
  const j = await r.json()
  if (j.error) throw Error(j.error)
  return j.value
}
function toast(t) {
  clearTimeout(toastTimer)
  $('toast').textContent = t
  $('toast').style.display = 'block'
  toastTimer = setTimeout(() => ($('toast').style.display = 'none'), 5500)
}
function dialog(title, body) {
  modal.innerHTML =
    `<div class="between"><h2>${title}</h2>${btn('close', '', 'x', 'plain', 'Close')}</div>` +
    body
  modal.showModal()
}
function confirmAction(title, t, go) {
  dialog(
    title,
    `<p>${esc(t)}</p><div class="flex">${btn('close', 'Cancel')}${btn(go, title, '', 'primary')}</div>`,
  )
}
const nav = [
  ['Workspace', 'layout-dashboard'],
  ['Runs', 'history'],
  ['Harnesses', 'blocks'],
  ['Usage', 'chart-no-axes-column'],
  ['GitHub', 'github'],
]
function shell() {
  $('side').innerHTML =
    `<div class="brand"><img src="mark.svg">Relay</div>${nav.map(([k, i]) => btn('view:' + k, '<span>' + k + '</span>', i, 'nav ' + (k === view ? 'active' : ''), k)).join('')}
 <div class="label">Conversations</div><div class="recent">${
   state.runs
     .filter(
       (r, i, all) => all.findIndex((x) => threadOf(x) === threadOf(r)) === i,
     )
     .slice(0, 7)
     .map((r) =>
       btn(
         'run:' + r.id,
         '<span class="cut">' + esc(r.goal) + '</span>',
         'circle-dot',
         'nav small' + (cur && threadOf(cur) === threadOf(r) ? ' current' : ''),
         r.goal,
       ),
     )
     .join('') || '<div class="small" style="padding:0 14px">No runs yet</div>'
 }</div>
 <div class="bottom">${btn('terminal', '<span>Terminal</span>', 'terminal', 'nav', 'Open Relay Terminal')}<div class="local flex">${dot('green')}<div><h3>Local server</h3><small>Connected</small></div></div></div>`
  $('top').innerHTML =
    `<img class="mobile" src="mark.svg" width="26"><span class="desk">Relay</span>${state.queue?.length ? btn('view:Runs', state.queue.length + ' queued', 'clock-3', 'small purple') : ''}<span class="desk">${icon('chevron-right')}</span><strong>${view}</strong><div class="grow"></div>${state.runs[0]?.status === 'Running' && view !== 'Runs' ? btn('run:' + state.runs[0].id, state.runs[0].choice ? 'Choose harness' : 'Live run', 'activity', 'small purple') : ''}<button class="plain small" data-a="view:Harnesses">${dot('green')}${Object.values(state.agents).filter((a) => a.ready).length} harnesses ready</button><div style="height:21px;border-right:1px solid var(--line)"></div><button class="plain" data-a="view:GitHub">${icon('github')}<span class="desk">${esc(state.gh || 'Connect')}</span></button><div class="avatar">${esc((state.gh || 'Me').slice(0, 2).toUpperCase())}</div>`
}
function quota(full = false) {
  return `<div class="card pad"><div class="between"><h2 class="flex">${icon('activity')}Usage & limits</h2>${btn('scan', '', 'refresh-cw', 'plain tiny', 'Refresh limits')}</div><small>Remaining quota · ${esc(new Date(state.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}</small>
 ${Object.entries(state.agents)
   .filter(([k]) => full || ['codex', 'agy', 'claude'].includes(k))
   .map(
     ([
       k,
       a,
     ]) => `<div class="quota"><div class="flex">${logo(k)}<h3 class="grow">${a.name}</h3>${a.plan ? `<span class="tag muted" style="text-transform:capitalize">${esc(a.plan)}</span>` : ''}</div>
 ${
   a.limits
     .filter((w) => full || !w.group || w.group === a.limits[0].group)
     .sort((a, b) => a.label.localeCompare(b.label))
     .map(
       (w, i, arr) =>
         `${w.group && (!i || arr[i - 1].group !== w.group) ? '<div class="small" style="margin-top:10px">' + esc(w.group) + '</div>' : ''}<div class="limit"><div class="between">${esc(w.label)}<b>${w.left}%</b></div><div class="meter"><div style="width:${w.left}%;--bar:${w.left <= 15 ? '#eb9c68' : k === 'agy' ? '#53cabe' : '#a37aff'}"></div></div>${full ? '<small>Resets ' + date(w.reset) + '</small>' : ''}</div>`,
     )
     .join('') ||
   `<div class="small" style="margin-top:9px">${a.ready ? 'No quota reported' : a.desktop ? 'Pair under Harnesses' : a.installed ? 'Sign in to reconnect' : 'CLI unavailable'}</div>`
 }</div>`,
   )
   .join('')}
 ${full ? '' : '<div class="line"></div>' + btn('view:Usage', 'View all usage', 'arrow-up-right', 'plain small purple')}</div>`
}
function agents(full = false) {
  return `<div class="card pad"><div class="between"><h2>Harnesses</h2>${btn(full ? 'scan' : 'view:Harnesses', full ? 'Rescan' : 'Manage', full ? 'refresh-cw' : '', 'plain purple small')}</div>
 ${Object.entries(state.agents)
   .map(([k, a]) => {
     const note =
       a.note ||
       (k === 'claude'
         ? 'Restricted file tools'
         : k === 'agy'
           ? 'Sandboxed file tools'
           : 'Sandboxed CLI')
     const control = !a.installed
       ? '<small>Missing</small>'
       : a.desktop && (!a.ready || full)
         ? state.access === 'ready'
           ? btn('pair:' + k, a.ready ? 'Pair again' : 'Pair chat', '', 'small')
           : btn('permit', 'Enable', '', 'small')
         : a.ready
           ? '<small class="green">Ready</small>'
           : btn('login:' + k, 'Sign in', '', 'small')
     return `<div class="flex agent">${logo(k)}<div class="grow"><h3>${k === a.name ? esc(k) : esc(a.name)}</h3>${full ? '<small>' + esc(note) + (a.ready ? ' · Connected' : '') + '</small>' : ''}</div>${a.desktop && a.ready && full ? btn('unpair:' + k, 'Disconnect', '', 'small') : ''}${control}</div>`
   })
   .join('')}</div>`
}
const folder = () =>
  btn(
    'folder',
    '<span class="cut">' + esc(name(cwd)) + '</span>' + icon('chevron-down'),
    'folder',
    'folder',
    cwd || 'New project',
  )
function workspace() {
  page.innerHTML = `<div class="grid"><div class="stack"><div class="between"><div class="intro"><small>WORKSPACE</small><h1>What shall we build?</h1></div>${btn('reset', 'Reset', 'rotate-ccw', 'plain small tiny')}</div>
 <div class="card hero"><div class="voice"><canvas id="wave"></canvas>${btn('mic', '', 'mic', '', 'Start or stop recording').replace('<button', '<button id="mic"')}<div id="voiceLabel">Speak your goal</div><small>${state.voice ? 'Whisper Large v3 Turbo · On device' : 'Local transcription unavailable'}</small></div>
 <div class="compose"><textarea id="goal" placeholder="Describe the outcome you want. Your orchestrator will choose the personas…" maxlength="24000">${esc(goal)}</textarea><div class="between">${folder()}${btn('start', 'Start run', 'play', 'primary')}</div><div class="flex small gap"><label class="flex grow"><input id="handsfree" type="checkbox" ${localStorage.handsfree === 'yes' ? 'checked' : ''}>Stop after 4 seconds of silence</label>${btn('voicehelp', 'Voice commands', 'audio-lines', 'plain tiny purple')}</div></div></div>
 <div class="between wrap"><h2>Quick setup</h2><div class="flex wrap">${btn('preset:solo', 'Solo', 'zap', 'small')}${btn('preset:build', 'Build & review', 'workflow', 'small')}${btn('preset:research', 'Research', 'layers', 'small')}</div></div><div id="team" class="card">${teamCard()}</div>
 ${state.runs.length ? runList(state.runs.slice(0, 3)) : ''}</div>
 <div class="stack right">${quota()}${agents()}</div></div>`
  wave()
}
function wave() {
  const el = $('wave')
  if (!el) return
  const w = el.clientWidth,
    h = 128,
    d = devicePixelRatio
  el.width = w * d
  el.height = h * d
  const c = el.getContext('2d')
  c.scale(d, d)
  c.lineCap = 'round'
  c.lineWidth = 2.4
  const spectrum = c.createLinearGradient(0, 0, w, 0)
  for (const [i, col] of [
    '#62e3cf',
    '#8960fc',
    '#ddb9ff',
    '#9666ff',
    '#68c8fc',
  ].entries())
    spectrum.addColorStop(i / 4, col)
  const live = record?.analyser,
    arr = new Uint8Array(128)
  if (live) live.getByteFrequencyData(arr)
  for (let i = 11; i < w / 2 - 12; i++)
    for (const sign of [-1, 1]) {
      if (i % 5 !== 1 || i < 56) continue
      let x = w / 2 + sign * i,
        t = (i - 56) / (w / 2 - 56),
        v = Math.sin(i * 0.89 + sign) * 0.18 + 0.82
      let y = live
        ? 3 + arr[Math.floor(t * 95)] * 0.22
        : 2 +
          v *
            (34 * Math.exp(-((t - 0.19) ** 2) / 0.008) +
              18 * Math.exp(-((t - 0.47) ** 2) / 0.01) +
              8 * Math.exp(-((t - 0.7) ** 2) / 0.012)) *
            (0.72 + 0.28 * Math.sin(i * 5.4 + sign))
      c.strokeStyle = spectrum
      c.globalAlpha = 0.98 - t * 0.63
      c.beginPath()
      c.moveTo(x, 64 - y)
      c.lineTo(x, 64 + y)
      c.stroke()
    }
  if (live) requestAnimationFrame(wave)
}
window.onresize = () => {
  if (!record) wave()
}
function runList(runs) {
  return `<div class="card"><div class="section between"><h2>Recent runs</h2><small>${runs.length} total</small></div>${runs.map((r) => `<button class="row nav" data-a="run:${r.id}">${logo(r.steps[0].agent)}<div class="grow" style="text-align:left"><div class="cut">${esc(r.goal)}</div><small>${esc(name(r.cwd))} · ${date(r.start)}</small></div>${status(r.status)}${icon('chevron-right')}</button>`).join('') || '<div class="center muted">Your first task will appear here.</div>'}</div>`
}
function usage() {
  const totals = Object.entries(state.agents).map(([k, a]) => {
    let all = state.runs
      .flatMap((r) => r.steps)
      .filter((s) => s.agent === k && s.start)
    return [
      k,
      a.name,
      all.reduce((n, s) => n + (s.tokens || 0), 0),
      all.length,
      all.some((s) => s.tokens != null),
    ]
  })
  return `<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(340px,100%),1fr))">${quota(true)}<div class="card pad"><h2>Relay activity</h2><small>All local runs · reported tokens including cache where supplied</small>${totals.map(([k, n, t, count, measured]) => `<div class="quota"><div class="flex">${logo(k)}<h3 class="grow">${n}</h3>${measured ? t.toLocaleString() : '—'}</div><div class="meter"><div style="width:${(100 * t) / Math.max(1, ...totals.map((x) => x[2]))}%"></div></div><small>${count} steps</small></div>`).join('')}<p class="small gap">Providers count cached tokens differently. Missing usage is excluded. Desktop chats do not report token counts. Refresh for the latest provider limits.</p></div></div>`
}
function github() {
  let r = repo
  return (
    `<div class="flex wrap">${folder()}<span class="grow"></span>${state.gh ? '<span class="flex green">' + icon('github') + esc(state.gh) + '</span>' : btn('login:gh', 'Sign in', 'github')}${btn('view:GitHub', 'Refresh', 'refresh-cw')}</div>` +
    (!cwd
      ? '<div class="card center muted">Select a project to see changes.</div>'
      : !r.repo
        ? btn('init', 'Initialize Git repository', 'git-branch')
        : r.repo !== cwd
          ? btn('root', 'Open repository root', 'folder')
          : `
 <div class="card pad stack"><div class="flex wrap">${icon('git-branch')}<h2>${esc(r.branch || 'Detached HEAD')}</h2><span class="grow small cut">${esc(r.remote || 'Local repository')}</span>${btn('branch', 'New branch', 'plus')}</div>
 <div class="flex wrap">${r.remote ? btn('push', 'Push branch', 'arrow-up') + btn('pr', 'Create PR', 'git-pull-request') : btn('publish', 'Publish private repository', 'github')}</div></div>
 <div class="card"><div class="section between"><h2>Changes</h2><small>${r.files.length} files</small></div>${r.files.map((f, i) => `<label class="row"><input type="checkbox" class="file" value="${i}"><code>${esc(f)}</code></label>`).join('') || '<div class="pad muted">Working tree clean</div>'}
 ${r.files.length ? `<div class="pad stack"><details><summary>Tracked diff · first 50,000 characters ${icon('chevron-down')}</summary><pre>${esc(r.diff || 'No tracked diff. Inspect new files in your editor before committing.')}</pre></details><small>Author · ${esc(r.author)}</small><input id="message" placeholder="Commit message">${btn('commit', 'Commit selected files', 'check', 'primary')}</div>` : ''}</div>
 <div class="card pad"><h2>Recent commits</h2><pre>${esc(r.log || 'No commits yet')}</pre></div>`)
  )
}
async function show(v = view, id) {
  if (record || transcribing)
    throw Error('Finish recording and transcription first')
  if (!id) document.body.classList.remove('focused')
  cleanScreen()
  cur = null
  history.replaceState(null, '', id ? '#run=' + id : location.pathname)
  const ver = ++version
  view = v
  shell()
  if (v === 'Workspace') return workspace()
  let body = ''
  if (v === 'Usage') body = usage()
  if (v === 'Harnesses')
    body =
      agents(true) +
      (state.detected?.length
        ? '<p class="muted">Also detected · ' +
          esc(state.detected.join(', ')) +
          ' · No execution adapter yet</p>'
        : '') +
      '<p class="muted">Grok Build uses its agent login. For ChatGPT and Grok Bot, enable Relay Bridge in macOS Accessibility. Open a dedicated private conversation in each app, leave its composer empty, then pair it here. Keep that chat selected during runs. Desktop agents receive your goal and prior results. They return text and proposed code. Use a CLI agent for local file changes. After signing in, click Rescan.</p>'
  if (v === 'Runs') {
    if (id) {
      const detail = await api('detail', { id })
      if (ver !== version) return
      cur = detail
      shell()
      body = runView(cur)
    } else {
      cur = null
      body =
        (state.queue.length
          ? '<section class="card"><div class="section"><h2>Queue</h2></div>' +
            queueMarkup(state.queue) +
            '</section>'
          : '') + runList(state.runs)
    }
  }
  if (v === 'GitHub') {
    repo = cwd ? await api('git', { cwd }) : null
    body = github()
  }
  if (ver !== version) return
  page.innerHTML = id
    ? '<div class="stack runpage">' + body + '</div>'
    : `<div class="stack"><div class="between"><h1>${v}</h1>${btn('view:Workspace', 'New task', 'plus', 'primary')}</div>${body}</div>`
  if (id) updateRun(cur)
}
async function choose(b) {
  const r = await api('folder', b)
  const carry = !cwd
  cwd = r.cwd
  state = await api('state')
  if (!carry || state.teams[cwd]) team = selectedTeam()
  modal.close()
  await show()
}
function pick() {
  dialog(
    'Project folder',
    `<p>Choose a trusted folder. Grok Build runs with workspace trust and sandboxing. Build and Fix can edit its files. Selected providers receive your task and relevant project content.</p>${btn('browse', 'Choose folder', 'folder-open', 'nav')}${btn('new', 'Create project', 'plus', 'nav')}${state.folders.map((f, i) => btn('recent:' + i, '<span class="cut">' + esc(f) + '</span>', 'folder', 'nav', f)).join('')}<div class="line"></div><input id="dir" placeholder="Absolute folder path">${btn('path', 'Use folder', 'arrow-right', 'primary')}`,
  )
}
function initial() {
  team = selectedTeam()
}
async function action(a) {
  const [k, x] = a.split(':'),
    i = Number(x)
  if (k === 'focusdesk') {
    document.body.classList.toggle('focused')
    window.dispatchEvent(new Event('resize'))
    return
  }
  if (k === 'files') {
    panel('output')
    $('artifacts').scrollIntoView({ block: 'nearest' })
    return
  }
  if (k === 'panel') {
    panel(x)
    document.querySelector('.inscroll').scrollTop = 0
    return
  }
  if (k === 'sendturn') return sendTurn()
  if (k === 'step') {
    panel('flow')
    const el = $('timeline').querySelector('[data-idx="' + i + '"]')
    if (el) {
      el.open = true
      el.scrollIntoView({ block: 'nearest' })
    }
    return
  }
  if (k === 'closefile') {
    inspected = null
    $('fileview').innerHTML = ''
    return
  }
  if (['resume', 'hold', 'canceljob', 'first'].includes(k)) {
    await api('queue', {
      id: x,
      op: {
        resume: 'resume',
        hold: 'pause',
        canceljob: 'cancel',
        first: 'first',
      }[k],
    })
    state = await api('state')
    if (cur) {
      const head = state.runs[0]
      if (
        head?.status === 'Running' &&
        head.id !== cur.id &&
        threadOf(head) === threadOf(cur) &&
        !record &&
        !transcribing &&
        !$('guidance').value
      )
        return show('Runs', head.id)
      updateRun(cur)
    } else await show('Runs')
    return
  }
  if (k === 'preset') return applyPreset(x)
  if (k === 'resolve') {
    if (!cur?.choice || cur.choice.ticket !== x) return
    await api('resolve', {
      id: cur.id,
      ticket: x,
      agent: cur.choice.options[Number(a.split(':')[2])].agent,
    })
    return
  }
  if (k === 'jumpLatest') {
    pinned = true
    $('messages').scrollTop = $('messages').scrollHeight
    return
  }
  if (k === 'voicehelp')
    return dialog(
      'Voice commands',
      '<p>Choose a trusted project and describe the outcome. For example, “Build an interactive pricing calculator. Have the reviewer check rounding. Relay, run task.”</p><p>The orchestrator selects from enabled personas after each result. Mention a preferred persona or harness if desired. Say “Relay, run task” at the end to start automatically. Otherwise edit the transcript before starting.</p>',
    )
  if (
    [
      'profile',
      'apply',
      'drop',
      'saveteam',
      'follow',
      'expandlog',
      'preview',
      'local',
      'loadlocal',
      'reload',
      'hide',
      'expand',
      'share',
      'inspect',
      'reveal',
    ].includes(k)
  )
    return studioAction(k, x)
  if (k === 'close') return modal.close()
  if (k === 'view') {
    if (x === 'Runs') state = await api('state')
    return show(x)
  }
  if (k === 'terminal') {
    await api('terminal')
    return
  }
  if (k === 'mic') return microphone()
  if (k === 'scan') {
    if (record || transcribing) throw Error('Finish recording first')
    toast('Checking local agents and quotas…')
    state = await api('scan')
    await show()
    toast('Refreshed')
    return
  }
  if (k === 'folder') {
    if (record || transcribing) throw Error('Finish recording first')
    return pick()
  }
  if (k === 'browse') return choose({})
  if (k === 'new')
    return dialog(
      'Create project',
      '<p>Creates a Git repository under Documents/Relay Projects.</p><input id="project" placeholder="Project name">' +
        btn('create', 'Create', 'plus', 'primary'),
    )
  if (k === 'create') return choose({ create: $('project').value.trim() })
  if (k === 'path') return choose({ cwd: $('dir').value.trim() })
  if (k === 'recent') return choose({ cwd: state.folders[i] })
  if (k === 'root') return choose({ cwd: repo.repo })
  if (k === 'reset') {
    if (record || transcribing) return
    goal = ''
    pr = ''
    initial()
    return workspace()
  }
  if (k === 'start') {
    if (record || transcribing) throw Error('Finish voice input first')
    goal = $('goal').value
    if (!goal.trim()) {
      $('goal').focus()
      throw Error('Speak or type your task first')
    }
    pr = parseVoice(goal).pr || ''
    if (!state.agents[team.lead.agent]?.ready) {
      await show('Harnesses')
      throw Error(
        'Connect your orchestrator or choose a ready harness in Workspace.',
      )
    }
    if (!cwd) {
      cwd = (await api('folder', { create: 'Project ' + Date.now() })).cwd
      state = await api('state')
      workspace()
    }
    const r = await api('run', { cwd, goal, team, pr })
    state = await api('state')
    goal = ''
    return show('Runs', r.id)
  }
  if (k === 'run') return show('Runs', x)
  if (k === 'unpair') {
    await api('unpair', { agent: x })
    state = await api('state')
    return show()
  }
  if (k === 'permit') {
    await api('permit')
    toast('Enable Relay Bridge under Accessibility, then rescan.')
    return
  }
  if (k === 'pair')
    return confirmAction(
      'Pair chat',
      'Select a dedicated private ' +
        x +
        ' conversation with no other participants or drafts. Relay will send a connection test there, then use that chat for future tasks. Keep the app focused while it types.',
      'connect:' + x,
    )
  if (k === 'connect') {
    modal.close()
    toast('Testing the selected chat. This may take a minute…')
    await api('pair', { agent: x })
    state = await api('state')
    await show()
    toast('Chat paired')
    return
  }
  if (k === 'stop') {
    await api('stop', { id: cur.id })
    state = await api('state')
    cur = await api('detail', { id: cur.id })
    return updateRun(cur)
  }
  if (k === 'changes') {
    cwd = cur.cwd
    team = selectedTeam()
    return show('GitHub')
  }
  if (k === 'reuse') {
    cwd = cur.cwd
    goal = cur.goal
    team = structuredClone(cur.team || selectedTeam())
    pr = cur.pr
    return show('Workspace')
  }
  if (k === 'login') {
    await api('login', { agent: x })
    toast('Complete sign-in in the terminal. Relay will check again.')
    let tries = 0
    const checkLogin = async () => {
      const update = await api('scan')
      if (x === 'gh' ? update.gh : update.agents[x]?.ready) {
        state = update
        if (!cwd && !state.agents[team.lead.agent]?.ready) initial()
        shell()
        if (!modal.open && ['Harnesses', 'GitHub'].includes(view)) await show()
        toast('Connected')
      } else if (++tries < 12)
        setTimeout(() => checkLogin().catch(() => {}), 10000)
    }
    setTimeout(() => checkLogin().catch(() => {}), 7000)
    return
  }
  if (k === 'branch' || k === 'publish')
    return dialog(
      k === 'branch' ? 'New branch' : 'Publish all commits to GitHub',
      `<p>${k === 'branch' ? 'Switch to a new branch.' : 'Creates a private repository and pushes your committed history. Check your commits for secrets first.'}</p><input id="gitname" placeholder="Name">${btn('git:' + k, k === 'branch' ? 'Create branch' : 'Publish privately', 'github', 'primary')}`,
    )
  if (k === 'pr')
    return dialog(
      'Create pull request',
      '<p>From ' +
        esc(repo.branch) +
        ' to the default branch of ' +
        esc(repo.remote) +
        '. Push the branch first.</p><input id="title" placeholder="Title"><textarea rows="5" id="body" placeholder="Description"></textarea>' +
        btn('git:pr', 'Create PR', 'git-pull-request', 'primary'),
    )
  if (k === 'push')
    return confirmAction(
      'Push branch',
      'Push committed history from ' + repo.branch + ' to ' + repo.remote + '?',
      'git:push',
    )
  if (k === 'git' || k === 'commit' || k === 'init') {
    const files = [...document.querySelectorAll('.file:checked')].map((f) =>
      repo.files[f.value].slice(3),
    )
    const b = {
      cwd,
      remote: repo.remote,
      branch: repo.branch,
      files,
      message: $('message')?.value,
      name: $('gitname')?.value,
      title: $('title')?.value,
      body: $('body')?.value,
    }
    modal.close()
    toast('Working…')
    const result = await api(x || k, b)
    await show()
    if (/^https:\/\/github\.com\//.test(result))
      dialog(
        'GitHub',
        '<p><a target="_blank" rel="noopener" href="' +
          esc(result) +
          '">' +
          esc(result) +
          '</a></p>',
      )
    else toast(result || 'Done')
  }
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-a]')
  if (!b || waiting) return
  waiting = true
  b.disabled = true
  try {
    await action(b.dataset.a)
  } catch (err) {
    if (modal.open) {
      let m = $('error')
      if (!m) {
        m = document.createElement('p')
        m.id = 'error'
        m.className = 'red'
        modal.append(m)
      }
      m.textContent = err.message
    } else toast(err.message)
  } finally {
    b.disabled = false
    waiting = false
  }
})
document.oninput = (e) => {
  if (e.target.id === 'guidance') drafts.set(threadOf(cur), e.target.value)
  if (e.target.id === 'goal') goal = e.target.value
  if (e.target.id === 'prNumber') pr = e.target.value
}
document.onchange = (e) => {
  if (e.target.id === 'delivery') return timing()
  if (e.target.id === 'handsfree') {
    localStorage.handsfree = e.target.checked ? 'yes' : 'no'
    return
  }
  teamChange(e.target)
}
document.addEventListener('keydown', (e) => {
  if (
    e.target.id === 'guidance' &&
    e.key === 'Enter' &&
    !e.shiftKey &&
    !e.isComposing
  ) {
    e.preventDefault()
    if (!e.repeat) document.querySelector('[data-a=sendturn]').click()
  }
})

function wav(samples) {
  const raw = new ArrayBuffer(44 + samples.length * 2),
    v = new DataView(raw)
  for (const [i, str] of [
    [0, 'RIFF'],
    [8, 'WAVEfmt '],
    [36, 'data'],
  ])
    for (let j = 0; j < str.length; j++) v.setUint8(i + j, str.charCodeAt(j))
  for (const [i, n] of [
    [4, raw.byteLength - 8],
    [16, 16],
    [24, 16000],
    [28, 32000],
    [40, raw.byteLength - 44],
  ])
    v.setUint32(i, n, true)
  for (const [i, n] of [
    [20, 1],
    [22, 1],
    [32, 2],
    [34, 16],
  ])
    v.setUint16(i, n, true)
  samples.forEach((n, i) =>
    v.setInt16(44 + 2 * i, Math.min(1, Math.max(-1, n)) * 32767, true),
  )
  return raw
}
async function microphone() {
  const b = $('mic'),
    label = $('voiceLabel')
  if (!state.voice) throw Error('Whisper is not installed')
  if (!navigator.mediaDevices)
    throw Error('Open Relay in Chrome or Safari and allow microphone access.')
  if (!record) {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true },
    })
    try {
      const context = new AudioContext(),
        source = context.createMediaStreamSource(stream),
        analyser = context.createAnalyser(),
        rec = new MediaRecorder(stream),
        parts = []
      analyser.fftSize = 256
      source.connect(analyser)
      rec.ondataavailable = (e) => parts.push(e.data)
      rec.start(1000)
      record = { rec, parts, stream, context, analyser, start: Date.now() }
      let heard = 0
      const samples = new Uint8Array(analyser.fftSize)
      record.silence = setInterval(() => {
        analyser.getByteTimeDomainData(samples)
        if (samples.some((n) => Math.abs(n - 128) > 4)) heard = Date.now()
        if (
          ($('handsfree')?.checked ?? localStorage.handsfree === 'yes') &&
          heard &&
          Date.now() - heard > 4000
        )
          b.click()
      }, 100)
      record.timer = setInterval(() => {
        let t = Math.floor((Date.now() - record.start) / 1000)
        label.textContent =
          'Listening · ' +
          Math.floor(t / 60) +
          ':' +
          String(t % 60).padStart(2, '0') +
          ' · Click to stop'
        if (t >= 900) b.click()
      }, 500)
      b.classList.add('hot')
      b.innerHTML = icon('square')
      label.textContent = 'Listening…'
      wave()
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop())
      throw e
    }
    return
  }
  const { rec, parts, stream, context, timer } = record
  clearInterval(timer)
  clearInterval(record.silence)
  record = null
  transcribing = true
  let launch = false
  label.textContent = 'Transcribing locally…'
  b.classList.remove('hot')
  b.innerHTML = icon('audio-lines')
  try {
    await new Promise((resolve) => {
      rec.onstop = resolve
      rec.stop()
    })
    stream.getTracks().forEach((t) => t.stop())
    const decoded = await context.decodeAudioData(
      await new Blob(parts).arrayBuffer(),
    )
    const offline = new OfflineAudioContext(
        1,
        Math.ceil(decoded.duration * 16000),
        16000,
      ),
      src = offline.createBufferSource()
    src.buffer = decoded
    src.connect(offline.destination)
    src.start()
    const pcm = (await offline.startRendering()).getChannelData(0)
    if (!pcm.some((x) => Math.abs(x) > 0.006))
      throw Error('No audio detected. Check the microphone input.')
    const r = await api('voice', wav(pcm))
    if (!r.text) throw Error('No speech recognized. Try again.')
    const field = $('guidance') || $('goal')
    const route = parseVoice((field.value + ' ' + r.text).trim())
    if (cur) drafts.set(threadOf(cur), route.goal)
    else goal = route.goal
    if (route.uncertain) toast('Check the transcript before starting.')
    launch = route.run
    field.value = route.goal
    field.focus()
  } finally {
    stream.getTracks().forEach((t) => t.stop())
    context.close()
    transcribing = false
    b.innerHTML = icon('mic')
    label.textContent = cur ? '' : 'Speak your goal'
    wave()
  }
  if (launch) await action(cur ? 'sendturn' : 'start')
}
async function boot() {
  state = await api('state')
  cwd = state.folders[0] || ''
  initial()
  const requested = location.hash.slice(5)
  if (requested && state.runs.some((r) => r.id === requested))
    await show('Runs', requested)
  else await show()
  window.onhashchange = () => {
    if (location.hash.startsWith('#run='))
      show('Runs', location.hash.slice(5)).catch((e) => toast(e.message))
  }
  let busy = false,
    pulseTime = 0
  setInterval(async () => {
    if (busy || waiting || modal.open || record || transcribing) return
    const running =
      state.runs.some((r) => r.status === 'Running') ||
      cur?.status === 'Running'
    if (
      !running &&
      !cur &&
      !state.queue.length &&
      Date.now() - state.at < 180000
    ) {
      if (Date.now() - pulseTime < 4000) return
      pulseTime = Date.now()
      try {
        const pulse = await api('pulse')
        if (
          pulse.id !== state.runs[0]?.id ||
          pulse.status !== state.runs[0]?.status ||
          pulse.queued !== state.queue.length
        ) {
          state = await api('state')
          shell()
          if (
            !waiting &&
            !record &&
            !transcribing &&
            !modal.open &&
            view === 'Runs' &&
            !cur
          )
            await show('Runs')
        }
      } catch (e) {
        toast(e.message)
      }
      return
    }
    busy = true
    try {
      const next = await api(
        running || Date.now() - state.at < 180000 ? 'state' : 'scan',
      )
      if (waiting || modal.open || record || transcribing) return
      const prior = state.runs[0]?.id
      state = next
      shell()
      if (view === 'Runs') {
        if (cur) {
          const head = state.runs[0]
          if (
            head &&
            head.id !== prior &&
            head.id !== cur.id &&
            threadOf(head) === threadOf(cur) &&
            !$('guidance')?.value &&
            !share &&
            !$('viewer')?.firstChild
          )
            return await show('Runs', head.id)
          const id = cur.id,
            latest = await api('detail', { id })
          if (viewedRun === id && view === 'Runs') {
            cur = latest
            updateRun(cur)
          }
        } else await show('Runs')
      }
      if (view === 'Usage' || view === 'Harnesses') await show()
      if (view === 'Workspace' && document.querySelector('.right')) {
        document.querySelector('.right').innerHTML = quota() + agents()
        if (!$('team').contains(document.activeElement))
          $('team').innerHTML = teamCard()
      }
    } catch (e) {
      toast(e.message)
    } finally {
      busy = false
    }
  }, 1000)
}
boot().catch((e) => toast(e.message))
