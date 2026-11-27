import { FormEvent, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, errorText } from '../lib/api'
import { apiUrl } from '../lib/config'
import { STATE_LABEL, formatWhen, type CardItem, type Category, type StudyFile } from '../lib/types'
import { PageTitle } from '../components/Shell'
import { Button, Empty, Field, inputClass, Spinner, useToast } from '../components/ui'

export function Cards() {
  const [state, setState] = useState('')
  const cards = useQuery({
    queryKey: ['cards', state],
    queryFn: () => api<{ items: CardItem[] }>(`/api/cards${state ? `?state=${state}` : ''}`),
  })
  return (
    <div>
      <PageTitle title="Cartões" action={<Link to="/cartoes/novo"><Button>Novo cartão</Button></Link>} />
      <div className="mb-4 flex flex-wrap gap-2">
        {['', 'NEW', 'LEARNING', 'REVIEW', 'RELEARNING'].map((value) => (
          <button key={value || 'all'} className={`rounded-full px-3 py-1 text-sm ${state === value ? 'bg-accentSoft text-accent' : 'border border-line'}`} onClick={() => setState(value)}>
            {value ? STATE_LABEL[value as CardItem['state']] : 'Todos'}
          </button>
        ))}
      </div>
      {cards.isLoading ? <Spinner /> : null}
      {cards.data && !cards.data.items.length ? <Empty title="Nenhum cartão">Crie um cartão ou gere sugestões a partir de uma nota.</Empty> : null}
      <div className="grid gap-3">
        {cards.data?.items.map((card) => (
          <Link key={card.id} to={`/cartoes/${card.id}`} className="rounded-2xl border border-line bg-elevated px-4 py-3">
            <div className="flex justify-between gap-3 text-xs text-muted">
              <span>{STATE_LABEL[card.state]}{card.audioFileId ? ' · com áudio' : ''}</span>
              <span>{card.suspended ? 'Suspenso' : `vence ${formatWhen(card.due)}`}</span>
            </div>
            <p className="mt-1 font-semibold">{card.front}</p>
          </Link>
        ))}
      </div>
    </div>
  )
}

export function CardPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const toast = useToast()
  const prefill = (location.state || {}) as { front?: string; back?: string; sourceNoteId?: string; sourceFileId?: string; categoryIds?: string[] }
  const queryClient = useQueryClient()
  const existing = useQuery({ queryKey: ['card', id], queryFn: () => api<CardItem>(`/api/cards/${id}`), enabled: Boolean(id) })
  const categories = useQuery({ queryKey: ['categories', 'all'], queryFn: () => api<{ items: Category[] }>('/api/categories?archived=1') })
  const audios = useQuery({ queryKey: ['files', true], queryFn: () => api<{ items: StudyFile[] }>('/api/files?audio=1') })
  const card = existing.data
  const [categoryIds, setCategoryIds] = useState<string[] | null>(null)
  const [audioFileId, setAudioFileId] = useState<string | null>(null)
  const [audioReady, setAudioReady] = useState(!id)
  const [uploading, setUploading] = useState(false)
  const selected = categoryIds ?? card?.categories.map((item) => item.id) ?? prefill.categoryIds ?? []

  useEffect(() => {
    if (!card || audioReady) return
    setAudioFileId(card.audioFileId)
    setAudioReady(true)
  }, [card, audioReady])

  async function uploadAudio(list: FileList | null) {
    const file = list?.[0]
    if (!file) return
    setUploading(true)
    try {
      const body = new FormData()
      body.append('file', file)
      const saved = await api<StudyFile>('/api/files', { method: 'POST', body })
      setAudioFileId(saved.id)
      await queryClient.invalidateQueries({ queryKey: ['files'] })
      toast('Áudio anexado ao cartão.')
    } catch (error) {
      toast(errorText(error))
    } finally {
      setUploading(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const payload = {
      front: String(data.get('front') || ''),
      back: String(data.get('back') || ''),
      tags: String(data.get('tags') || '').split(',').map((item) => item.trim()).filter(Boolean),
      categoryIds: selected,
      audioFileId,
      sourceNoteId: card?.sourceNoteId || prefill.sourceNoteId || null,
      sourceFileId: card?.sourceFileId || prefill.sourceFileId || null,
      suspended: data.get('suspended') === 'on',
      pinned: data.get('pinned') === 'on',
    }
    try {
      if (id) await api(`/api/cards/${id}`, { method: 'PATCH', body: JSON.stringify(payload) })
      else await api('/api/cards', { method: 'POST', body: JSON.stringify(payload) })
      await queryClient.invalidateQueries({ queryKey: ['cards'] })
      navigate('/cartoes')
    } catch (error) {
      toast(errorText(error))
    }
  }

  if (id && (existing.isLoading || !audioReady)) return <Spinner />
  const attached = audios.data?.items.find((item) => item.id === audioFileId)

  return (
    <form className="mx-auto max-w-2xl space-y-4" onSubmit={submit}>
      <PageTitle title={id ? 'Editar cartão' : 'Novo cartão'} />
      <Field label="Pergunta"><textarea className={inputClass} name="front" required defaultValue={card?.front || prefill.front || ''} /></Field>
      <Field label="Resposta"><textarea className={inputClass} name="back" required defaultValue={card?.back || prefill.back || ''} /></Field>
      <Field label="Áudio">
        <div className="space-y-3 rounded-2xl border border-line p-3">
          <p className="text-sm text-muted">O áudio fica disponível na revisão, junto com a pergunta.</p>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-line px-3 py-2 text-sm">
            <span>{uploading ? 'Enviando…' : 'Enviar áudio'}</span>
            <input className="sr-only" type="file" accept="audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/mp4,audio/m4a,audio/ogg,.mp3,.wav,.m4a,.ogg" disabled={uploading} onChange={(event) => void uploadAudio(event.target.files)} />
          </label>
          {(audios.data?.items.length || 0) > 0 ? (
            <select
              className={inputClass}
              aria-label="Escolher áudio da biblioteca"
              value={audioFileId || ''}
              onChange={(event) => setAudioFileId(event.target.value || null)}
            >
              <option value="">Sem áudio</option>
              {audios.data?.items.map((item) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </select>
          ) : null}
          {audioFileId ? (
            <div className="space-y-2">
              <p className="text-sm font-semibold">{attached?.name || 'Áudio anexado'}</p>
              <audio className="w-full" controls src={apiUrl(`/api/files/${audioFileId}/content`)} preload="metadata" />
              <Button type="button" variant="ghost" onClick={() => setAudioFileId(null)}>Remover áudio</Button>
            </div>
          ) : null}
        </div>
      </Field>
      <Field label="Tags"><input className={inputClass} name="tags" defaultValue={card?.tags.join(', ') || ''} /></Field>
      <Field label="Categorias">
        <div className="max-h-40 space-y-1 overflow-auto rounded-xl border border-line p-2">
          {(categories.data?.items || []).map((category) => (
            <label key={category.id} className="flex gap-2 text-sm">
              <input type="checkbox" checked={selected.includes(category.id)} onChange={(event) => setCategoryIds(event.target.checked ? [...selected, category.id] : selected.filter((item) => item !== category.id))} />
              {category.name}
            </label>
          ))}
        </div>
      </Field>
      <label className="flex gap-2 text-sm"><input type="checkbox" name="pinned" defaultChecked={card?.pinned} /> Fixar</label>
      <label className="flex gap-2 text-sm"><input type="checkbox" name="suspended" defaultChecked={card?.suspended} /> Suspender</label>
      {card ? <p className="text-sm text-muted">{STATE_LABEL[card.state]} · estabilidade {card.stability.toFixed(2)} · dificuldade {card.difficulty.toFixed(2)} · lapsos {card.lapses}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button>Salvar</Button>
        {id ? <Button type="button" variant="ghost" onClick={() => api(`/api/cards/${id}/reset`, { method: 'POST' }).then(() => existing.refetch())}>Reiniciar progresso</Button> : null}
        {id ? <Button type="button" variant="danger" onClick={() => api(`/api/cards/${id}`, { method: 'DELETE' }).then(() => navigate('/cartoes'))}>Excluir</Button> : null}
      </div>
      {card?.reviews?.length ? (
        <ul className="space-y-1 text-sm text-muted">
          {card.reviews.map((review) => <li key={review.id}>{formatWhen(review.reviewedAt)} · nota {review.rating} · {STATE_LABEL[review.stateAfter as CardItem['state']] || review.stateAfter}</li>)}
        </ul>
      ) : null}
    </form>
  )
}
