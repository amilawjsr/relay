let team,
  editing,
  feed = true,
  share,
  viewedRun
const harness = (k) => state.agents[k]?.name || k
function selectedTeam() {
  return structuredClone(state.teams[cwd] || state.defaults)
}
function picker(id, p) {
  const a = state.agents[p.agent]
  return (
    '<div class="pickers">' +
    fields(
      'h' + id,
      Object.entries(state.agents).map(([k, v]) => [
        k,
        v.name + (v.ready ? '' : ' · offline'),
        !v.ready && k !== p.agent,
      ]),
      p.agent,
      logo(p.agent),
    ) +
    fields(
      'm' + id,
      [
        ['', a.desktop ? 'Current chat model' : 'Default model'],
        ...a.models.map((m) => [m, m]),
      ],
      p.model,
    ) +
    '</div>'
  )
}
function remaining(p) {
  const a = state.agents[p.agent]
  if (!a.ready) return '<span class="tag amber">Offline</span>'
  const left = a.limits
    .filter(
      (w) =>
        Number.isFinite(w.left) &&
        (!w.reset || w.reset > Date.now()) &&
        (!w.group ||
          (/claude|gpt/i.test(p.model) ? /claude|gpt/i : /gemini/i).test(
            w.group,
          )),
    )
    .sort((a, b) => a.left - b.left)[0]?.left
  return left == null
    ? ''
    : '<span class="tag ' +
        (left <= 10 ? 'amber' : 'green') +
        '">' +
        left +
        '% left</span>'
}
function teamCard() {
  const lead = team.lead
  return (
    '<div class="section between"><h2 class="flex">' +
    icon('workflow') +
    'Orchestrator</h2>' +
    btn('profile:lead', 'Settings', 'settings-2', 'plain small purple') +
    '</div>' +
    '<div class="pad">' +
    picker('lead', lead) +
    '<p class="small gap">' +
    remaining(lead) +
    ' Chooses who to involve after each result. Up to ' +
    team.limit +
    ' delegations.</p></div>' +
    '<div class="section between teamline"><h2 class="flex">' +
    icon('users') +
    'Personas</h2>' +
    btn('profile:new', 'Add persona', 'plus', 'plain purple small') +
    '</div>' +
    '<div class="people">' +
    team.people
      .map(
        (p, i) =>
          '<button data-a="profile:' +
          i +
          '" class="person ' +
          (p.enabled ? '' : 'off') +
          '">' +
          logo(p.agent) +
          '<div class="grow"><h3 class="cut">' +
          esc(p.name) +
          '</h3><small class="cut">' +
          esc(harness(p.agent)) +
          ' · ' +
          esc(p.model || p.role) +
          '</small></div>' +
          (p.enabled ? remaining(p) : '') +
          dot(
            !p.enabled
              ? 'muted'
              : state.agents[p.agent]?.ready
                ? 'green'
                : 'amber',
          ) +
          icon('chevron-right') +
          '</button>',
      )
      .join('') +
    '</div>' +
    '<div class="between pad wrap"><small class="grow">' +
    team.people.filter((p) => p.enabled && state.agents[p.agent].ready).length +
    ' available · ' +
    (cwd ? 'Saved per project' : 'Select a project to save') +
    '</small>' +
    btn('saveteam', 'Save setup', 'check', 'small') +
    '</div>'
  )
}
function profile(which) {
  const isLead = which === 'lead'
  editing = structuredClone(
    isLead
      ? team.lead
      : which === 'new'
        ? {
            name: '',
            agent: team.lead.agent,
            model: team.lead.model,
            role: 'Plan',
            note: '',
            enabled: true,
          }
        : team.people[Number(which)],
  )
  dialog(
    isLead
      ? 'Orchestrator settings'
      : which === 'new'
        ? 'Add persona'
        : 'Edit persona',
    '<div class="gap">' +
      (isLead
        ? ''
        : '<label>Persona name<input id="pname" placeholder="Design critic" maxlength="50" value="' +
          esc(editing.name) +
          '"></label>') +
      '<label>Harness and model</label><div id="chooseprofile">' +
      picker('edit', editing) +
      '</div>' +
      (isLead
        ? '<label>Maximum delegations<input id="limit" type="number" min="1" max="10" value="' +
          team.limit +
          '"></label>'
        : '<label>Capability</label>' +
          fields(
            'capability',
            state.modes.map((m) => [m, m]),
            editing.role,
          ) +
          '<small>Build and Fix allow project edits. Other roles inspect and report.</small>') +
      '<label class="block gap">Instructions<textarea id="brief" maxlength="4000" rows="4" placeholder="When should this persona be used? What should it deliver?">' +
      esc(editing.note) +
      '</textarea></label>' +
      (isLead
        ? ''
        : '<label class="flex"><input type="checkbox" style="width:auto;margin:0" id="enable" ' +
          (editing.enabled ? 'checked' : '') +
          '> Available to orchestrator</label>') +
      '<div class="between gap">' +
      (!isLead && which !== 'new'
        ? btn('drop:' + which, 'Remove', 'trash-2', 'plain red')
        : '<span></span>') +
      btn('apply:' + which, 'Apply', 'check', 'primary') +
      '</div></div>',
  )
}
async function saveTeam() {
  if (!cwd) return
  const stored = await api('team', { cwd, team })
  state.teams[cwd] = stored
}
function teamChange(el) {
  if (!['hlead', 'mlead', 'hedit', 'medit'].includes(el.id)) return false
  const isEdit = el.id.endsWith('edit')
  const p = isEdit ? editing : team.lead
  if (el.id[0] === 'h') {
    p.agent = el.value
    p.model = ''
  } else p.model = el.value
  if (isEdit) $('chooseprofile').innerHTML = picker('edit', editing)
  else {
    $('team').innerHTML = teamCard()
    saveTeam().catch((e) => toast(e.message))
  }
  return true
}
function cleanScreen() {
  share?.getTracks().forEach((t) => t.stop())
  share = null
  viewedRun = null
}
function runView(r) {
  viewedRun = r.id
  feed = true
  return (
    '<section class="card pad"><div class="between wrap"><div class="flex grow"><span id="rstatus">' +
    status(r.status) +
    '</span><span class="cut muted">' +
    esc(name(r.cwd)) +
    '</span><small id="elapsed"></small></div><div class="flex" id="actions"></div></div><h2 class="goal">' +
    esc(r.goal) +
    '</h2></section>' +
    '<div id="choice" role="alert"></div><div id="outcome"></div>' +
    '<div class="monitor"><div class="stack"><section class="card"><div class="between section"><h2 class="flex">' +
    icon('terminal') +
    'Live console</h2><div class="flex">' +
    btn('follow', 'Following', '', 'plain small purple') +
    btn('expandlog', '', 'panel-left', 'plain', 'Expand console') +
    '</div></div><div id="console" tabindex="0" aria-label="Harness activity"></div><div id="steer" class="flex pad"><input class="grow" id="guidance" placeholder="Guide the next decision…" maxlength="3000">' +
    btn('guide', '', 'send', 'primary', 'Send guidance') +
    '</div></section>' +
    '<section class="card"><div class="section between"><h2 class="flex">' +
    icon('monitor') +
    'Browser & output</h2>' +
    btn('share', 'Watch window', 'app-window', 'plain purple small') +
    '</div><div class="pad"><div id="browserEvents"></div><div id="sources" class="flex wrap"></div><div id="viewer"></div><small class="block gap">Watch a tab, window or display on this device. Video stays in your browser. Only trusted local apps should be opened.</small></div></section></div>' +
    '<div class="stack"><section class="card"><div class="section"><h2>Decisions & handoffs</h2></div><div id="timeline"></div></section><section class="card"><div class="section between"><h2>Project files</h2>' +
    btn('changes', 'Git diff', 'git-branch', 'plain small purple') +
    '</div><div id="artifacts"></div></section></div></div>'
  )
}
const timeOf = (t) => new Date(t).toLocaleTimeString([], { hour12: false })
function updateRun(r) {
  if (r.id !== viewedRun || !$('console')) return
  const running = r.status === 'Running'
  const replace = (id, html) => {
    const el = $(id)
    if (el._markup !== html) {
      el.innerHTML = html
      el._markup = html
    }
  }
  const q = r.choice
  replace('rstatus', status(q ? 'Needs choice' : r.status))
  replace(
    'choice',
    q
      ? `<section class="card pad decision"><h2>${esc(q.role)} needs your choice</h2><p>${esc(q.harness)} · ${esc(q.reason)} ${q.reset ? ' · Resets ' + date(q.reset) : ''}</p><div class="flex wrap">${q.options.map((o, i) => btn('resolve:' + q.ticket + ':' + i, logo(o.agent) + esc((o.keep ? 'Keep ' : i === 0 ? 'Suggested · ' : '') + o.name + (o.left != null ? ' · ' + o.left + '%' : ' · quota unknown')), '', i === 0 && !o.keep ? 'primary' : '')).join('')}</div><small class="block gap">${q.options.length ? 'Switches apply to this role for this run only. A new harness uses its default model and receives the goal and relevant results.' : 'No available alternative. Stop and reconnect a harness before starting again.'}</small></section>`
      : '',
  )

  replace(
    'elapsed',
    Math.round(((r.end || Date.now()) - r.start) / 1000) +
      's · ' +
      (r.steps.some((s) => s.tokens != null)
        ? r.steps.reduce((a, x) => a + (x.tokens || 0), 0).toLocaleString() +
          ' reported tokens'
        : 'Tokens unreported'),
  )
  replace(
    'actions',
    (r.entries.length
      ? btn('preview:0', 'Preview', 'play', 'primary small')
      : '') +
      (running
        ? btn('stop', 'Stop', 'square', 'red')
        : btn('reuse', 'Reuse goal', 'rotate-ccw', 'small')),
  )
  $('steer').classList.toggle('hidden', !running || !r.team)
  const outcome = r.outcome || (!running && r.steps.at(-1)?.output) || ''
  const error = r.steps.findLast((s) => s.error)?.error
  replace(
    'outcome',
    outcome || (!running && error)
      ? '<div class="card pad result"><h2 class="flex">' +
          icon('circle-check') +
          'Outcome</h2><pre>' +
          esc(outcome || error) +
          '</pre></div>'
      : '',
  )
  $('outcome').classList.toggle('hidden', !$('outcome').innerHTML)
  const logs =
    r.events ||
    r.steps.map((s, i) => ({
      time: s.start || r.start,
      step: i,
      kind: 'history',
      text: s.activity || s.role,
    }))
  const log = $('console'),
    pos = log.scrollTop
  const live = r.steps.find((x) => x.status === 'Running')
  replace(
    'console',
    logs
      .map(
        (e) =>
          '<div class="event"><time>' +
          timeOf(e.time) +
          '</time><div><b class="ev-' +
          e.kind +
          '">' +
          esc(r.steps[e.step]?.persona || r.steps[e.step]?.role || 'Relay') +
          ' · ' +
          esc(e.kind) +
          '</b><div>' +
          esc(e.text) +
          '</div></div></div>',
      )
      .join('') +
      (running && live
        ? '<div class="event"><time>●</time><div class="purple">' +
          esc(live.partial || harness(live.agent) + ' working…') +
          '</div></div>'
        : ''),
  )
  log.scrollTop = feed ? log.scrollHeight : pos
  document.querySelector('[data-a=follow]').textContent = feed
    ? 'Following'
    : 'Follow'
  const timeline = $('timeline')
  const opened = [...timeline.querySelectorAll('details[open]')].map(
    (d) => d.dataset.idx,
  )
  replace(
    'timeline',
    r.steps
      .map(
        (s, i) =>
          '<details data-idx="' +
          i +
          '"><summary>' +
          logo(s.agent) +
          '<div class="grow"><h3>' +
          esc(s.persona || s.role) +
          '</h3><small class="cut">' +
          esc(harness(s.agent)) +
          ' · ' +
          esc(s.actual || s.model || 'Default') +
          '</small></div>' +
          '<small class="metric">' +
          (s.start
            ? Math.round(((s.end || Date.now()) - s.start) / 1000) + 's'
            : '') +
          (s.tokens != null
            ? '<br>' + s.tokens.toLocaleString() + ' tok'
            : '') +
          '</small>' +
          status(s.status) +
          '</summary>' +
          (s.note ? '<small>' + esc(s.note) + '</small>' : '') +
          '<pre>' +
          esc(s.error || s.output || s.activity || s.status) +
          '</pre></details>',
      )
      .join(''),
  )
  for (const i of opened)
    timeline.querySelector('[data-idx="' + i + '"]')?.setAttribute('open', '')
  const links = [
    ...new Set(
      (r.events || [])
        .map((e) => e.text)
        .concat(r.steps.map((s) => s.output || ''))
        .join('\n')
        .match(
          /http:\/\/(?:localhost|127\.0\.0\.1):[0-9]{2,5}(?:\/[a-zA-Z0-9_.~/-]*)?/g,
        ) || [],
    ),
  ].filter((x) => !x.startsWith(location.origin))
  const browser = logs.filter(
    (e) =>
      e.kind === 'browser' ||
      (e.kind === 'tool' && /playwright|browser_/i.test(e.text)),
  )
  replace(
    'browserEvents',
    browser.length
      ? '<div class="browserlog"><div class="label">Recent browser actions</div>' +
          browser
            .slice(-4)
            .map(
              (e) =>
                '<div class="small"><time>' +
                timeOf(e.time) +
                '</time> ' +
                esc(e.text.slice(0, 240)) +
                '</div>',
            )
            .join('') +
          '</div>'
      : '',
  )
  const files = [
    ...(r.entries || []).map((file) => ({ file, action: 'HTML' })),
    ...(r.files || []).filter((x) => !r.entries.includes(x.file)),
  ]
  replace(
    'sources',
    r.entries
      .map((f, i) =>
        btn('preview:' + i, 'Preview ' + esc(f), 'play', 'primary small'),
      )
      .join('') +
      links
        .map(
          (url) =>
            '<a target="_blank" rel="noopener noreferrer" href="' +
            esc(url) +
            '">' +
            esc(url) +
            ' ↗</a>',
        )
        .join('') +
      '<button data-a="local" class="small">Local URL</button>',
  )
  replace(
    'artifacts',
    files
      .map(
        (x) =>
          '<div class="flex artifact"><div class="grow"><h3 class="cut" title="' +
          esc(x.file) +
          '">' +
          esc(x.file) +
          '</h3><small>' +
          x.action +
          '</small></div>' +
          (x.action === 'Removed'
            ? ''
            : btn(
                'inspect:' + encodeURIComponent(x.file),
                '',
                'file-code-2',
                'plain',
                'Read file',
              ) +
              btn(
                'reveal:' + encodeURIComponent(x.file),
                '',
                'folder',
                'plain',
                'Reveal in Finder',
              )) +
          '</div>',
      )
      .join('') || '<p class="pad small">No project files detected yet.</p>',
  )
}
function clearViewer() {
  share?.getTracks().forEach((t) => t.stop())
  share = null
  if ($('viewer')) $('viewer').innerHTML = ''
}
function renderFrame(url) {
  const target = new URL(url)
  if (
    !['localhost', '127.0.0.1'].includes(target.hostname) ||
    target.protocol !== 'http:' ||
    target.username ||
    target.password ||
    target.origin === location.origin
  )
    throw Error('Enter a local HTTP app URL with its port.')
  modal.close()
  clearViewer()
  $('viewer').innerHTML =
    '<div class="between gap"><a class="cut small" href="' +
    esc(target.href) +
    '" target="_blank" rel="noopener noreferrer">Open in new tab ↗</a><div class="flex">' +
    btn('reload', '', 'refresh-cw', 'plain', 'Reload preview') +
    btn('expand', '', 'monitor', 'plain', 'Fullscreen') +
    btn('hide', '', 'x', 'plain', 'Close preview') +
    '</div></div><iframe title="Project preview" sandbox="allow-scripts allow-same-origin allow-forms allow-pointer-lock" allow="fullscreen" referrerpolicy="no-referrer" src="' +
    esc(target.href) +
    '"></iframe>'
  $('viewer').scrollIntoView({ block: 'nearest' })
}
async function studioAction(k, x) {
  if (k === 'profile') return profile(x)
  if (k === 'saveteam') {
    if (!cwd) return pick()
    await saveTeam()
    toast('Project setup saved')
    return
  }
  if (['drop', 'apply'].includes(k)) {
    const previous = structuredClone(team)
    if (k === 'drop') team.people.splice(+x, 1)
    else {
      editing.note = $('brief').value
      if (x === 'lead') {
        const limit = Number($('limit').value)
        if (!Number.isInteger(limit) || limit < 1 || limit > 10)
          throw Error('Choose 1 to 10 delegations.')
        team.limit = limit
        team.lead = editing
      } else {
        editing.name = $('pname').value.trim()
        editing.role = $('capability').value
        editing.enabled = $('enable').checked
        if (
          !editing.name ||
          team.people.some(
            (p, i) =>
              String(i) !== x &&
              p.name.toLowerCase() === editing.name.toLowerCase(),
          )
        )
          throw Error('Use a unique persona name.')
        if (
          state.agents[editing.agent].desktop &&
          ['Build', 'Fix'].includes(editing.role)
        )
          throw Error('Use a CLI harness for local file edits.')
        team.people[x === 'new' ? team.people.length : Number(x)] = editing
      }
    }
    try {
      await saveTeam()
    } catch (e) {
      team = previous
      throw e
    }
    modal.close()
    $('team').innerHTML = teamCard()
    return
  }
  if (k === 'follow') {
    feed = !feed
    return updateRun(cur)
  }
  if (k === 'expandlog') return $('console').requestFullscreen()
  if (k === 'guide') {
    const text = $('guidance').value.trim()
    if (!text) return
    await api('guide', { id: cur.id, text })
    $('guidance').value = ''
    toast('Sent to the orchestrator for its next decision')
    return
  }
  if (k === 'preview') {
    const r = cur
    const url = await api('preview', { id: r.id, file: r.entries[Number(x)] })
    return renderFrame(url)
  }
  if (k === 'local')
    return dialog(
      'Open local app',
      '<p>Paste a running development server URL. You can also open it in its own tab if embedding is blocked.</p><input id="devurl" placeholder="http://localhost:5173/">' +
        btn('loadlocal', 'Open', 'monitor', 'primary'),
    )
  if (k === 'loadlocal') return renderFrame($('devurl').value.trim())
  if (k === 'reload') {
    const f = $('viewer').querySelector('iframe')
    f.src = f.src
    return
  }
  if (k === 'hide') return clearViewer()
  if (k === 'expand')
    return $('viewer').querySelector('iframe,video').requestFullscreen()
  if (k === 'share') {
    if (!navigator.mediaDevices?.getDisplayMedia)
      throw Error('Open Relay in Chrome for window sharing.')
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: false,
    })
    clearViewer()
    share = stream
    $('viewer').innerHTML =
      '<div class="between gap"><span class="green">Live · local only</span>' +
      btn('expand', '', 'monitor', 'plain', 'Fullscreen') +
      btn('hide', 'Stop watching', 'square', 'small') +
      '</div><video autoplay muted playsinline></video>'
    $('viewer').querySelector('video').srcObject = stream
    stream.getVideoTracks()[0].onended = () => {
      if (share === stream) clearViewer()
    }
    $('viewer').scrollIntoView({ block: 'nearest' })
    return
  }
  if (k === 'inspect' || k === 'reveal') {
    const file = decodeURIComponent(x),
      text = await api(k, { id: cur.id, file })
    if (k === 'inspect') dialog(esc(file), '<pre>' + esc(text) + '</pre>')
    return
  }
}
