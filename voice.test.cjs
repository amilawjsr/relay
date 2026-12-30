const test = require('node:test')
const assert = require('node:assert/strict')
const parse = require('./public/voice.js')

test('routes three agents and accepts Whisper sentence punctuation', () => {
  const r = parse(
    'Use Grok Build to build a dashboard. Then ask Grok Bot to review the concept. Then ask ChatGPT to summarize the feedback. Relay. Run task.',
  )
  assert.deepEqual(
    r.steps.map((s) => [s.agent, s.role]),
    [
      ['Grok Build', 'Build'],
      ['Grok Bot', 'Concept review'],
      ['ChatGPT', 'Plan'],
    ],
  )
  assert.equal(r.run, true)
  assert.ok(!r.goal.includes('Relay'))
})
test('keeps the draft until an explicit launch phrase', () => {
  assert.equal(parse('Ask ChatGPT to plan a project').run, false)
  assert.equal(parse('Use Grok to check. Relay, run task.').run, false)
  assert.equal(parse('Do not use Grok Bot. Relay, run task.').run, false)
})
test('matches known model selection and distinguishes ChatGPT Codex', () => {
  const r = parse(
    'Use ChatGPT Codex to build a calculator then have ChatGPT review it.',
    [{ agent: 'codex', role: 'Build', model: 'selected' }],
  )
  assert.equal(r.steps[0].model, 'selected')
  assert.equal(r.steps[1].agent, 'ChatGPT')
})
test('keeps multi-sentence instructions through a Whisper pause', () => {
  const r = parse(
    'Use Grok Build to read the number in the seed file. Create a file named result with twice that number, and report both numbers. Then ask Grok Bot to review the arithmetic and add 7 to the doubled number. Then ask ChatGPT to summarize the three numbers and report their sum. Relay. Run task.',
  )
  assert.deepEqual(
    r.steps.map((s) => s.role),
    ['Build', 'Code review', 'Plan'],
  )
  assert.match(r.steps[0].note, /Create a file/)
  assert.doesNotMatch(r.steps[0].note, /Then ask/)
  assert.ok(r.run)
})
