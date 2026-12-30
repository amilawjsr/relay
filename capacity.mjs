export function capacity(agent, model = '', now = Date.now()) {
  return (agent.limits || [])
    .filter(
      (w) =>
        Number.isFinite(w.left) &&
        (!w.reset || w.reset > now) &&
        (!w.group ||
          (/claude|gpt/i.test(model) ? /claude|gpt/i : /gemini/i).test(
            w.group,
          )),
    )
    .sort((a, b) => a.left - b.left)[0]
}
export function choiceFor(s, agents, failure = '') {
  const current = agents[s.agent],
    w = capacity(current, s.model)
  if (!failure && current.ready && (!w || w.left > 10)) return
  const reason =
    failure ||
    (!current.ready
      ? 'Connection unavailable'
      : w.label + ' · ' + w.left + '% left')
  const options = Object.entries(agents)
    .filter(
      ([id, a]) =>
        id !== s.agent &&
        a.ready &&
        !(a.desktop && ['Build', 'Fix'].includes(s.role)),
    )
    .map(([id, a]) => ({
      agent: id,
      name: a.name,
      left: capacity(a)?.left,
      desktop: a.desktop,
    }))
    .filter((x) => x.left == null || x.left > 10)
    .sort(
      (a, b) =>
        Number(!!a.desktop) - Number(!!b.desktop) ||
        (b.left ?? -1) - (a.left ?? -1),
    )
  if (!failure && current.ready && w?.left > 0)
    options.push({
      agent: s.agent,
      name: current.name,
      keep: true,
      left: w.left,
    })
  return {
    role: s.persona || s.role,
    harness: current.name,
    reason,
    options,
    reset: w?.reset,
  }
}
