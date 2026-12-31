// A project can have multiple independent threads. Each turn has its own monitor.
let pane = 'flow',
  pinned = true,
  inspected,
  fileVersion
const threadOf = (r) => r.thread || r.id
const panes = [
  ['flow', 'Flow', 'workflow'],
  ['output', 'Output', 'monitor'],
  ['activity', 'Log', 'terminal'],
  ['waiting', 'Queue', 'clock-3'],
]
const drafts = new Map()
function chatView(r) {
  pane = 'flow'
  pinned = true
  inspected = null
  return `<div class="splitdesk">
  <section class="talk card"><div class="between section"><h2 class="flex">${icon('audio-lines')}Conversation</h2><small id="turn"></small></div>
  <div id="messages" tabindex="0" aria-label="Conversation history"></div>
  <div id="outcome"></div><div id="latest" hidden>${btn('jumpLatest', 'Latest', 'arrow-down', 'small')}</div><div id="pendingLine"></div>
  <div id="steer"><textarea rows="2" id="guidance" aria-label="Follow-up message" placeholder="Ask a follow-up or refine the goal…" maxlength="24000">${esc(drafts.get(threadOf(r)) || '')}</textarea>
  <div class="between wrap"><select id="delivery" aria-label="Message timing"><option value="next">Next turn</option><option value="guide">Guide this run</option><option value="later">Schedule…</option></select>
  <div class="flex"><small id="voiceLabel"></small>${btn('mic', '', 'mic', 'plain', 'Dictate follow-up').replace('<button', '<button id="mic"')}${btn('sendturn', '', 'arrow-up', 'primary', 'Send message')}</div></div>
  <input class="hidden" type="datetime-local" aria-label="Local start time" id="due"><small id="sendhint"></small></div></section>
  <section class="insights card"><div class="tabs">${panes.map(([id, title, ic]) => btn('panel:' + id, title, ic, 'plain small')).join('')}</div>
  <div class="inscroll"><div id="flow"><div id="meters"></div><div class="section between"><h2>Decisions & handoffs</h2><small id="countsteps"></small></div><div id="timeline"></div></div>
  <div id="output"><div class="between section"><h2>Browser & output</h2>${btn('share', 'Watch window', 'app-window', 'plain purple small')}</div>
  <div class="pad"><div id="sources" class="flex wrap"></div><div id="viewer"></div><div id="browserEvents"></div></div>
  <div class="section between"><h2>Project files</h2>${btn('changes', 'Git diff', 'git-branch', 'plain small purple')}</div><div id="artifacts"></div><div id="fileview"></div></div>
  <div id="activity"><div class="between section"><h2>Live console</h2><div class="flex">${btn('follow', 'Following', '', 'plain small purple')}${btn('expandlog', '', 'panel-left', 'plain', 'Expand console')}</div></div><div id="console" tabindex="0" aria-label="Harness activity"></div></div>
  <div id="waiting"></div></div></section></div>`
}
function panel(id) {
  if (!panes.some((p) => p[0] === id)) return
  pane = id
  for (const [key] of panes) {
    $(key).classList.toggle('hidden', key !== id)
    document
      .querySelector('[data-a="panel:' + key + '"]')
      .classList.toggle('picked', key === id)
  }
  if (id === 'activity' && feed)
    $('console').scrollTop = $('console').scrollHeight
}
function queueMarkup(list) {
  return (
    list
      .map(
        (q, i) =>
          `<div class="job"><div class="between"><small>${esc(name(q.cwd))} · ${q.at > Date.now() ? date(q.at) : 'Ready'} </small><div class="flex">${btn('first:' + q.id, '', 'arrow-up', 'plain tiny', 'Move to front and run when free')}${btn((q.paused ? 'resume:' : 'hold:') + q.id, q.paused ? 'Resume' : 'Pause', '', 'plain small')}${btn('canceljob:' + q.id, '', 'x', 'plain tiny', 'Cancel queued turn')}</div></div><div>${esc(q.goal)}</div>${q.paused ? '<p class="amber">' + esc(q.paused) + '</p>' : ''}</div>`,
      )
      .join('') ||
    '<p class="pad muted">No pending turns. Type a follow-up to continue.</p>'
  )
}
function timing() {
  const mode = $('delivery').value
  $('due').classList.toggle('hidden', mode !== 'later')
  $('sendhint').textContent =
    mode === 'guide'
      ? 'Applied at the next decision. The current tool continues.'
      : mode === 'later'
        ? 'Local time. Relay must be running. Overdue turns start when available.'
        : 'Enter to send · Shift + Enter for a new line'
}
function usageMap(r) {
  const colors = [
    '#ae86ff',
    '#5bd5bd',
    '#f5b783',
    '#78b5fc',
    '#e587af',
    '#e8df75',
  ]
  const groups = new Map()
  let total = 0
  for (const s of r.steps) {
    if (!groups.has(s.agent))
      groups.set(s.agent, { steps: [], sum: 0, known: 0 })
    const v = groups.get(s.agent)
    v.steps.push(s)
    if (s.tokens != null) {
      v.sum += s.tokens
      v.known++
      total += s.tokens
    }
  }
  const list = [...groups]
  return `<div class="pad stats"><div class="between"><h2>Turn usage</h2><small>${r.files?.length || 0} ${r.files?.length === 1 ? 'file' : 'files'} changed</small></div>
 <div class="strip">${list.map(([key, v], i) => `<i style="width:${(100 * v.sum) / (total || 1)}%;background:${colors[i]}"></i>`).join('')}</div>
 ${list
   .map(([key, v], i) => {
     const bits = [
       ['input', 'in'],
       ['output', 'out'],
       ['read', 'cache read'],
       ['write', 'cache write'],
       ['cached', 'cached within input'],
     ]
       .map(([prop, title]) => {
         const values = v.steps
           .map((s) => s.usage?.[prop])
           .filter(Number.isFinite)
         return values.length
           ? values.reduce((a, b) => a + b, 0).toLocaleString() + ' ' + title
           : ''
       })
       .filter(Boolean)
     const available = remaining({
       agent: key,
       model: v.steps.at(-1).model || '',
     })
     return `<div class="statline"><i style="background:${colors[i]}"></i><div class="grow"><div class="between"><strong>${esc(harness(key))}</strong><span>${v.known ? v.sum.toLocaleString() + ' tok' : 'Unreported'}</span></div><small>${bits.join(' · ')}${v.known && v.known < v.steps.length ? ' · partial' : ''}</small></div>${available}</div>`
   })
   .join(
     '',
   )}<small>Reported tokens by harness. Percentages show provider quota remaining.</small></div>`
}
function bubble(text, who = 'You', when = '', agent = '', id = '') {
  return `<article class="bubble ${agent ? '' : 'mine'}"><div class="flex">${agent ? logo(agent) : ''}<strong>${esc(who)}</strong><small>${esc(when)}</small></div><div class="words">${agent ? formatResult(text) : esc(text)}</div>${id}</article>`
}
function updateChat(r, replace) {
  const thread = threadOf(r),
    active = r.status === 'Running'
  const latest = state.runs.find((x) => threadOf(x) === thread)
  const list = state.queue.filter((q) => q.thread === thread)
  document.querySelector('.tabs [data-a="panel:output"]').title =
    (r.files?.length || 0) + ' changed files'
  document
    .querySelector('.tabs [data-a="panel:output"]')
    .classList.toggle('hasfiles', !!r.files?.length)
  replace(
    'waiting',
    '<div class="section between"><h2>Queued follow-ups</h2><small>' +
      list.length +
      ' pending</small></div>' +
      queueMarkup(list) +
      '<p class="pad small">One run at a time. Ready turns start in order. Pause affects all pending turns here. The up arrow moves one to the front and clears its schedule.</p>',
  )
  replace(
    'pendingLine',
    (latest && latest.id !== r.id
      ? btn(
          'run:' + latest.id,
          'Go to latest turn',
          'arrow-right',
          'small purple',
        )
      : '') +
      (list.length
        ? btn(
            'panel:waiting',
            list.length + ' queued' + (list[0].paused ? ' · paused' : ''),
            'clock-3',
            'small purple',
          )
        : ''),
  )
  const count = state.runs.filter((x) => threadOf(x) === thread).length
  replace(
    'turn',
    esc(name(r.cwd)) + ' · ' + count + (count === 1 ? ' turn' : ' turns'),
  )
  replace('countsteps', r.steps.length + ' steps')
  replace('meters', usageMap(r))
  drawRail(r, replace, list)
  const mode = $('delivery')
  mode.options[1].disabled = !active || !r.team
  if (!active && mode.value === 'guide' && !$('guidance').value)
    mode.value = 'next'
  timing()
  const chat = $('messages')
  const total = state.runs
    .filter((x) => threadOf(x) === thread)
    .flatMap((x) => x.steps)
  const sum = total.reduce((n, s) => n + (s.tokens || 0), 0)
  if (count > 1 && total.some((s) => s.tokens != null))
    $('turn').textContent =
      name(r.cwd) +
      ' · ' +
      count +
      ' turns' +
      ' · ' +
      sum.toLocaleString() +
      ' tok'
  if (!chat.onscroll)
    chat.onscroll = () => {
      pinned = chat.scrollHeight - chat.clientHeight - chat.scrollTop < 65
      $('latest').hidden = pinned
    }
  const past = r.history
    .map(
      (h) =>
        bubble(h.goal, 'You', date(h.start)) +
        (h.guidance || []).map((g) => bubble(g)).join('') +
        bubble(
          h.outcome || h.status,
          'Orchestrator',
          h.status,
          state.runs.find((s) => s.id === h.id)?.steps[0].agent ||
            r.steps[0].agent,
          btn(
            'run:' + h.id,
            'View turn',
            'arrow-up-right',
            'plain small purple',
          ),
        ),
    )
    .join('')
  let lines = []
  for (const [i, s] of r.steps.entries()) {
    const lead = s.role === 'Orchestrator',
      title = (s.persona || s.role) + ' · ' + harness(s.agent)
    const text = String(
      s.error || (s.end ? s.output : s.partial || s.activity) || s.status,
    )
    if (!lead && s.note)
      lines.push([
        s.start || r.start,
        `<div class="assignment">${icon('arrow-right')}<span>${esc(s.persona || s.role)} · ${esc(s.note.split('\n').at(-1).slice(0, 500))}</span></div>`,
      ])
    if (i === r.steps.length - 1 && r.outcome) continue
    const clipped = text.length > 360
    lines.push([
      s.end || Date.now() + 1,
      bubble(
        clipped ? text.slice(0, 360) + '…' : text,
        title,
        s.end ? timeOf(s.end) : s.status,
        s.agent,
        btn(
          'step:' + i,
          clipped ? 'Read full result' : 'Inspect step',
          'arrow-up-right',
          'plain small purple',
        ),
      ),
    ])
  }
  for (const m of r.messages || [])
    lines.push([m.time, bubble(m.text, 'You · guidance', timeOf(m.time))])
  const result = $('outcome')
  if (result.parentNode !== chat) chat.append(result)
  let transcript = $('transcript')
  if (!transcript) {
    transcript = document.createElement('div')
    transcript.id = 'transcript'
    chat.prepend(transcript)
  }
  replace(
    'transcript',
    past +
      bubble(r.goal, 'You', timeOf(r.start)) +
      lines
        .sort((a, b) => a[0] - b[0])
        .map((x) => x[1])
        .join(''),
  )
  if (pinned) chat.scrollTop = chat.scrollHeight
  panel(pane)
  const version = r.files?.find((f) => f.file === inspected)?.time
  if (inspected && version && fileVersion !== version && pane === 'output')
    readArtifact(inspected, version, false).catch(() => {})
}
async function sendTurn() {
  const text = $('guidance').value.trim(),
    mode = $('delivery').value
  if (!text) throw Error('Enter a message')
  if (record || transcribing) throw Error('Finish voice input first')
  const at = mode === 'later' ? new Date($('due').value).getTime() : undefined
  if (mode === 'later' && !(at > Date.now()))
    throw Error('Choose a future local time')
  const r = cur
  if (mode === 'guide' && r.status !== 'Running')
    throw Error('Run has finished. Send as a new turn.')
  await api(mode === 'guide' ? 'guide' : 'enqueue', {
    id: r.id,
    text,
    at,
    pr: parseVoice(text).pr,
  })
  drafts.delete(threadOf(r))
  $('guidance').value = ''
  $('delivery').value = 'next'
  pinned = true
  state = await api('state')
  const latest = state.runs.find((x) => threadOf(x) === threadOf(r))
  if (latest.id !== r.id) return show('Runs', latest.id)
  cur = await api('detail', { id: r.id })
  updateRun(cur)
  toast(
    mode === 'guide'
      ? 'Sent for the next decision'
      : at
        ? 'Scheduled'
        : 'Queued',
  )
}
function tabular(file, text) {
  let rows, keys
  if (/\.json$/i.test(file)) {
    try {
      let data = JSON.parse(text)
      if (!Array.isArray(data))
        data = Object.entries(data).map(([key, value]) => ({ key, value }))
      rows = data
        .slice(0, 100)
        .map((x) => (typeof x === 'object' && x !== null ? x : { value: x }))
      keys = [...new Set(rows.flatMap(Object.keys))].slice(0, 12)
    } catch {
      return ''
    }
  } else if (/\.(csv|tsv)$/i.test(file)) {
    const delim = /tsv$/i.test(file) ? '\t' : ','
    const values = []
    let row = [],
      cell = '',
      quote = false
    for (let i = 0; i <= text.length && values.length <= 100; i++) {
      let c = text[i] ?? '\n'
      if (c === '"') {
        if (quote && text[i + 1] === '"') {
          cell += '"'
          i++
        } else quote = !quote
      } else if (!quote && (c === delim || c === '\n')) {
        row.push(cell.trim())
        cell = ''
        if (c === '\n') {
          values.push(row)
          row = []
        }
      } else cell += c
    }
    keys = values.shift()?.slice(0, 12)
    rows = values
      .filter((row) => row.some(Boolean))
      .map((row) => Object.fromEntries(keys.map((k, i) => [k, row[i]])))
  } else return ''
  if (!keys?.length || !rows.length) return ''
  const numeric = (v) =>
    typeof v === 'string' || typeof v === 'number' ? Number(v) : NaN
  const max = keys.map((k) =>
    Math.max(0, ...rows.map((r) => Math.abs(numeric(r[k])) || 0)),
  )
  return (
    '<small>Sample · up to 100 rows and 12 columns</small><div class="sheet"><table><thead><tr>' +
    keys.map((k) => '<th>' + esc(k) + '</th>').join('') +
    '</tr></thead><tbody>' +
    rows
      .map(
        (row) =>
          '<tr>' +
          keys
            .map((k, i) => {
              let v = row[k],
                n = numeric(v)
              return (
                '<td style="--value:' +
                (max[i] && Number.isFinite(n)
                  ? (100 * Math.abs(n)) / max[i]
                  : 0) +
                '%">' +
                esc(
                  String(
                    typeof v === 'object' ? JSON.stringify(v) : (v ?? ''),
                  ).slice(0, 240),
                ) +
                '</td>'
              )
            })
            .join('') +
          '</tr>',
      )
      .join('') +
    '</tbody></table></div>'
  )
}
async function readArtifact(file, stamp, scroll = true) {
  const id = cur.id
  inspected = file
  fileVersion = stamp
  const text = await api('inspect', { id, file })
  if (cur?.id !== id || inspected !== file || fileVersion !== stamp) return
  const visual = tabular(file, text)
  $('fileview').innerHTML =
    '<div class="pad"><div class="between"><strong class="cut">' +
    esc(file) +
    '</strong>' +
    btn('closefile', '', 'x', 'plain', 'Close file') +
    '</div>' +
    visual +
    (visual ? '<details><summary>Source</summary>' : '') +
    '<pre>' +
    esc(text) +
    '</pre>' +
    (visual ? '</details>' : '') +
    '</div>'
  if (scroll) $('fileview').scrollIntoView({ block: 'nearest' })
}
function applyPreset(kind) {
  const base = structuredClone(state.defaults)
  const ready = Object.keys(state.agents).filter(
    (key) => state.agents[key].ready && !state.agents[key].desktop,
  )
  const lead = ready.includes(team.lead.agent) ? team.lead.agent : ready[0]
  if (!lead) throw Error('Connect a coding harness in Harnesses first.')
  base.lead.agent = lead
  if (lead === team.lead.agent) base.lead.model = team.lead.model
  const quota = (k) =>
    Math.min(
      ...state.agents[k].limits.map((w) => w.left).filter(Number.isFinite),
      101,
    )
  const others = ready
    .filter((k) => k !== lead)
    .sort((a, b) => quota(b) - quota(a))
  const other = others.find((k) => quota(k) > 10) || lead
  base.people =
    kind === 'research'
      ? [base.people[2], { ...base.people[1], role: 'Concept review' }]
      : base.people.slice(0, kind === 'solo' ? 1 : 2)
  base.people[0].agent = lead
  base.people[0].model = base.lead.model
  if (base.people[1]) base.people[1].agent = other
  if (kind === 'research')
    base.people[1].note =
      'Challenge assumptions and check the evidence in the research.'
  team = base
  $('team').innerHTML = teamCard()
  toast('Setup loaded. Save or start to keep it.')
}

// Only link to an entry already offered by the local preview server.
function formatResult(value, run) {
  const str = String(value)
  let html = '',
    end = 0
  const patterns =
    /\[([^\]\n]{1,100})\]\((file:\/\/[^)\n]{1,2000})\)|\x60([^\x60\n]{1,250})\x60|\*\*([^*\n]{1,250})\*\*/g
  for (const m of str.matchAll(patterns)) {
    html += esc(str.slice(end, m.index))
    end = m.index + m[0].length
    if (m[1]) {
      let file
      try {
        file = decodeURIComponent(new URL(m[2]).pathname).replace(
          /^\/(?=[A-Za-z]:)/,
          '',
        )
      } catch {}
      const i =
        run?.entries.findIndex(
          (f) => run.cwd.replaceAll('\\', '/') + '/' + f === file,
        ) ?? -1
      html +=
        i < 0
          ? esc(m[0])
          : btn('preview:' + i, esc(m[1]), 'play', 'small purple inline-open')
    } else if (m[3]) html += '<code>' + esc(m[3]) + '</code>'
    else html += '<strong>' + esc(m[4]) + '</strong>'
  }
  return html + esc(str.slice(end))
}

function duration(ms) {
  const seconds = Math.max(0, Math.round(ms / 1000))
  return seconds >= 60
    ? Math.floor(seconds / 60) + 'm ' + (seconds % 60) + 's'
    : seconds + 's'
}
function drawRail(r, replace, list) {
  const latest = r.steps.at(-1)
  const active = r.status === 'Running'
  const rail = $('routeRail')
  const previous = rail.dataset.length
  const bottom = rail.scrollLeft
  replace(
    'routeRail',
    r.steps
      .map((s, i) => {
        const card = `<span class="stepicon">${logo(s.agent)}${s.status === 'Done' ? '<i>' + icon('check') + '</i>' : ''}</span>
 <span class="grow"><strong class="cut">${esc(s.persona || s.role)}</strong><small class="cut">${esc(harness(s.agent))}${s.end && s.start ? ' · ' + duration(s.end - s.start) : ''}</small></span>`
        return btn(
          'step:' + i,
          card,
          '',
          'routeStep ' +
            (s.status === 'Running'
              ? 'liveNode'
              : s.status === 'Failed'
                ? 'errorNode'
                : s.status === 'Needs choice'
                  ? 'warnNode'
                  : ''),
          harness(s.agent) +
            ' · ' +
            s.status +
            ' · ' +
            (s.tokens == null
              ? 'Tokens unreported'
              : s.tokens.toLocaleString() + ' tokens'),
        )
      })
      .join('<span class="joiner">' + icon('arrow-right') + '</span>'),
  )
  rail.dataset.length = r.steps.length
  rail.scrollLeft = previous !== rail.dataset.length ? rail.scrollWidth : bottom
  const text = r.choice
    ? 'Waiting for your choice'
    : active
      ? latest.activity || 'Starting ' + harness(latest.agent)
      : r.status === 'Done'
        ? 'Outcome ready'
        : latest.error || r.status
  const files = r.files?.length || 0
  replace(
    'nowline',
    `<button data-a="panel:activity" class="plain grow small">${icon('activity')}<span class="cut" title="${esc(text)}">${esc(text)}</span></button>
 ${btn('files', files + ' file' + (files === 1 ? '' : 's'), 'file-code-2', 'plain small')}
 ${btn('panel:waiting', list.length + ' queued', 'clock-3', 'plain small')}`,
  )
}
