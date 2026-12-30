// Spoken instructions only affect the workflow. Publishing stays a separate action.
function parseVoice(text, prior = []) {
  const launch =
    /(?:^|[.,!?\s])relay[.,!?:\s]+(?:run|start)(?:\s+(?:the|this))?\s+(?:task|workflow)[.!?\s]*$/i
  const run = launch.test(text)
  const goal = text.replace(launch, '').trim()
  const aliases = {
    grokbuild: 'Grok Build',
    grokbot: 'Grok Bot',
    chatgpt: 'ChatGPT',
    codex: 'codex',
    chatgptcodex: 'codex',
    antigravity: 'agy',
    claude: 'claude',
    claudecode: 'claude',
  }
  const names =
    /\b(grok[ -]?(?:build|bot)|chat[ -]?g[ .-]?p[ .-]?t(?: codex)?|codex|anti[ -]?gravity|claude(?: code)?)\b/gi
  const matches = Array.from(goal.matchAll(names))
  const steps = []
  let uncertain = false
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i]
    const agent = aliases[m[0].toLowerCase().replace(/[^a-z]/g, '')]
    const left = goal.slice(
      i ? matches[i - 1].index + matches[i - 1][0].length : 0,
      m.index,
    )
    const right = goal
      .slice(m.index + m[0].length, matches[i + 1]?.index)
      .replace(/\bthen\s*(?:(?:ask|have|use|let|with|next|finally)\s*)?$/i, '')
      .replace(/[\s,.;:]+$/, '')
      .trim()
    const prefix = left
      .split(/\bthen\b|[.;]/i)
      .pop()
      .trim()
    if (/\b(?:don't|not|never|without|skip|instead of|avoid)\b/i.test(prefix)) {
      uncertain = true
      continue
    }
    if (
      !/(?:^|\b)(?:use|ask|have|let|with|using|by|to|and|then|via|first|next|finally|relay)[,\s]*$/i.test(
        prefix,
      ) &&
      prefix &&
      !/^[,:\s]*$/.test(prefix)
    ) {
      uncertain = true
      continue
    }
    const roleOf = (str) => {
      const found = str.match(
        /\b(pr review|pull request|review (?:the )?pr|concept review|review (?:the )?concept|code review|review|audit|check|critique|test|verify|plan|design|summari[sz]e|explain|brainstorm|draft|fix|repair|correct|build|implement|create|write|develop)\b/i,
      )
      if (!found) return ''
      const verb = found[1].toLowerCase()
      if (/pull request|\bpr\b/.test(verb)) return 'PR review'
      if (verb.includes('concept')) return 'Concept review'
      if (/review|audit|check|critique/.test(verb)) return 'Code review'
      if (/test|verify/.test(verb)) return 'Test'
      if (/fix|repair|correct/.test(verb)) return 'Fix'
      if (/build|implement|create|write|develop/.test(verb)) return 'Build'
      return 'Plan'
    }
    const role = roleOf(right) || roleOf(prefix) || (i ? 'Code review' : 'Plan')
    const model =
      prior.find((s) => s.agent === agent && s.role === role)?.model || ''
    steps.push({
      agent,
      role,
      model,
      note: right.replace(/^[:,\s]*(?:to\s+)?/i, ''),
    })
  }
  if (/\bgrok\b(?![ -]?(?:build|bot)\b)/i.test(goal)) uncertain = true
  const pr = goal.match(/\b(?:pr|pull request)\s*(?:number\s*)?#?(\d+)/i)?.[1]
  return { goal, steps, pr, run: run && !uncertain, uncertain }
}
if (typeof module !== 'undefined') module.exports = parseVoice
