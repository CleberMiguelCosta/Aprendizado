import assert from 'node:assert/strict'
import test from 'node:test'
import { blankCard, schedule } from './fsrs'

const settings = { requestRetention: 0.9, maximumInterval: 36500 }
const now = new Date('2026-01-01T12:00:00.000Z')

test('uma lembrança fácil fica mais distante do que uma falha', () => {
  const card = blankCard(now)
  const again = schedule(card, 1, now, settings, false)
  const easy = schedule(card, 4, now, settings, false)
  assert.ok(again.due.getTime() > now.getTime())
  assert.ok(easy.due.getTime() > again.due.getTime())
  assert.ok(easy.stability >= again.stability)
  assert.notEqual(easy.state, 'NEW')
})

test('um acerto em cartão de revisão empurra o vencimento para a frente', () => {
  const first = schedule(blankCard(now), 3, now, settings, false)
  const later = new Date(first.due.getTime() + 60_000)
  const second = schedule({ ...first, due: later }, 3, later, settings, false)
  assert.ok(second.due.getTime() > later.getTime())
  assert.ok(second.reps >= first.reps)
})
