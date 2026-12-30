import test from 'node:test'
import assert from 'node:assert/strict'
import { measure, history, memory, nextJob } from './conversation.mjs'
test('usage distinguishes cache subsets, extra cache charges and missing values', () => {
  assert.equal(
    measure({ input_tokens: 45, cached_input_tokens: 30, output_tokens: 4 })
      .tokens,
    49,
  )
  assert.equal(
    measure({
      inputTokens: 30,
      outputTokens: 4,
      cacheReadTokens: 8,
      cacheWriteTokens: 2,
    }).tokens,
    44,
  )
  assert.equal(measure({}).tokens, undefined)
  assert.equal(measure({ output_tokens: 0 }).tokens, 0)
})
test('context is bounded and stays in one project and conversation', () => {
  const r = { cwd: 'one', id: 'b', thread: 'a', goal: 'New' }
  const turns = history(
    [
      r,
      { ...r, id: 'x', cwd: 'two' },
      { ...r, id: 'a', goal: 'Old' },
      { ...r, thread: 'other', id: 'c' },
    ],
    r,
  )
  assert.deepEqual(
    turns.map((t) => t.goal),
    ['Old'],
  )
  assert.ok(memory(Array(10).fill({ goal: 'A'.repeat(3000) })).length < 16500)
})
test('waiting and paused conversations do not block other ready jobs', () => {
  const db = {
    paused: { x: 'Stopped' },
    queue: [
      { thread: 'x', at: 1 },
      { thread: 'b', at: 30 },
      { thread: 'a', at: 2 },
      { thread: 'c', at: 5 },
    ],
  }
  assert.equal(nextJob(db, 0), undefined)
  assert.equal(nextJob(db, 20).thread, 'a')
  assert.equal(nextJob(db, 35).thread, 'b')
})
