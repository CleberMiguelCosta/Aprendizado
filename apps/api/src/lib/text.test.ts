import assert from 'node:assert/strict'
import test from 'node:test'
import { buildSearch, fold, textFromTiptap } from './text'

test('fold remove acentos e caixa', () => {
  assert.equal(fold('  Ação   ÇÃO '), 'acao cao')
})

test('buildSearch junta partes dobradas', () => {
  assert.equal(buildSearch('Banco', 'de Dados'), 'banco de dados')
})

test('textFromTiptap percorre o documento', () => {
  const text = textFromTiptap({
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Olá' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'mundo' }] },
    ],
  })
  assert.equal(text, 'Olá mundo')
})
