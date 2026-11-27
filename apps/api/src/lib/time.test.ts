import assert from 'node:assert/strict'
import test from 'node:test'
import { dayKey, previousDay, zonedDayRange } from './time'

test('início do dia em São Paulo', () => {
  const { start, end } = zonedDayRange('2026-11-27', 'America/Sao_Paulo')
  assert.equal(start.toISOString(), '2026-11-27T03:00:00.000Z')
  assert.equal(end.toISOString(), '2026-11-28T02:59:59.999Z')
})

test('chave do dia respeita o fuso', () => {
  assert.equal(dayKey(new Date('2026-11-27T02:30:00.000Z'), 'America/Sao_Paulo'), '2026-11-26')
  assert.equal(dayKey(new Date('2026-11-27T03:00:00.000Z'), 'America/Sao_Paulo'), '2026-11-27')
})

test('dia anterior', () => {
  assert.equal(previousDay('2026-03-01'), '2026-02-28')
})
