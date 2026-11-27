import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, errorText } from '../lib/api'
import { Button, useToast } from '../components/ui'

type Suggestion = { front: string; back: string; tags: string[]; keep: boolean }

export function Assist({ sourceType, sourceId }: { sourceType: 'note' | 'file'; sourceId: string }) {
  const toast = useToast()
  const navigate = useNavigate()
  const [message, setMessage] = useState('')
  const [summary, setSummary] = useState('')
  const [items, setItems] = useState<Suggestion[]>([])
  const [pending, setPending] = useState(false)

  async function generate() {
    setPending(true)
    try {
      const result = await api<{ configured: boolean; message?: string; suggestions: Array<{ front: string; back: string; tags: string[] }> }>('/api/ai/cards', {
        method: 'POST',
        body: JSON.stringify({ sourceType, sourceId }),
      })
      if (!result.configured) {
        setMessage(result.message || 'A geração por IA não está configurada.')
        setItems([])
        return
      }
      setMessage('')
      setItems(result.suggestions.map((item) => ({ ...item, keep: true })))
      if (!result.suggestions.length) toast('A IA não encontrou cartões neste material.')
    } catch (error) {
      toast(errorText(error))
    } finally {
      setPending(false)
    }
  }

  async function summarize() {
    setPending(true)
    try {
      const result = await api<{ configured: boolean; message?: string; summary: string }>('/api/ai/summarize', {
        method: 'POST',
        body: JSON.stringify({ sourceType, sourceId }),
      })
      if (!result.configured) {
        setMessage(result.message || 'A geração por IA não está configurada.')
        return
      }
      setSummary(result.summary)
    } catch (error) {
      toast(errorText(error))
    } finally {
      setPending(false)
    }
  }

  async function confirm() {
    const chosen = items.filter((item) => item.keep && item.front.trim() && item.back.trim())
    if (!chosen.length) return toast('Marque ao menos um cartão.')
    await api('/api/cards/batch', {
      method: 'POST',
      body: JSON.stringify({
        cards: chosen.map((item) => ({
          front: item.front,
          back: item.back,
          tags: item.tags,
          sourceNoteId: sourceType === 'note' ? sourceId : null,
          sourceFileId: sourceType === 'file' ? sourceId : null,
        })),
      }),
    })
    toast(`${chosen.length} cartões salvos.`)
    setItems([])
    navigate('/cartoes')
  }

  async function saveSummary() {
    const blocks = summary.split(/\n+/).map((text) => text.trim()).filter(Boolean)
    const note = await api<{ id: string }>('/api/notes', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Resumo',
        content: { type: 'doc', content: blocks.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })) },
      }),
    })
    navigate(`/notas/${note.id}`)
  }

  return (
    <section className="rounded-3xl border border-line bg-elevated p-4">
      <h2 className="font-serif text-2xl">Gerar com IA</h2>
      <p className="mt-1 text-sm text-muted">Nada é salvo antes da sua confirmação.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="soft" disabled={pending} onClick={generate}>Sugerir cartões</Button>
        <Button variant="ghost" disabled={pending} onClick={summarize}>Resumir</Button>
      </div>
      {message ? <p className="mt-3 whitespace-pre-wrap text-sm text-warn" role="status">{message}</p> : null}
      {summary ? (
        <div className="mt-4 space-y-2">
          <textarea className="min-h-32 w-full rounded-xl border border-line bg-bg p-3" value={summary} onChange={(event) => setSummary(event.target.value)} aria-label="Resumo" />
          <Button onClick={saveSummary}>Salvar resumo como nota</Button>
        </div>
      ) : null}
      {items.length ? (
        <div className="mt-4 space-y-3">
          {items.map((item, index) => (
            <div key={index} className="rounded-2xl border border-line p-3">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={item.keep} onChange={(event) => setItems(items.map((current, currentIndex) => currentIndex === index ? { ...current, keep: event.target.checked } : current))} /> Incluir</label>
              <input className="mt-2 w-full rounded-lg border border-line bg-bg px-2 py-1" value={item.front} aria-label="Pergunta" onChange={(event) => setItems(items.map((current, currentIndex) => currentIndex === index ? { ...current, front: event.target.value } : current))} />
              <textarea className="mt-2 w-full rounded-lg border border-line bg-bg px-2 py-1" value={item.back} aria-label="Resposta" onChange={(event) => setItems(items.map((current, currentIndex) => currentIndex === index ? { ...current, back: event.target.value } : current))} />
            </div>
          ))}
          <Button onClick={confirm}>Salvar cartões escolhidos</Button>
        </div>
      ) : null}
    </section>
  )
}
