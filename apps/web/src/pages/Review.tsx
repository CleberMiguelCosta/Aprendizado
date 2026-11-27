import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import type { ReviewPayload } from '../lib/types'
import { formatWhen } from '../lib/types'
import { Button, Empty, Spinner } from '../components/ui'
import { ReviewAudio } from '../components/ReviewAudio'

const ratings = [
  ['again', 1, 'Novamente'],
  ['hard', 2, 'Difícil'],
  ['good', 3, 'Bom'],
  ['easy', 4, 'Fácil'],
] as const

export function Review() {
  const queryClient = useQueryClient()
  const review = useQuery({ queryKey: ['review-next'], queryFn: () => api<ReviewPayload>('/api/review/next') })
  const [shown, setShown] = useState(false)
  const [undoId, setUndoId] = useState<string | null>(null)
  const [live, setLive] = useState('')
  const started = useRef(Date.now())
  const card = review.data?.card

  useEffect(() => {
    setShown(false)
    started.current = Date.now()
  }, [card?.id])

  const rate = useMutation({
    mutationFn: (rating: 1 | 2 | 3 | 4) => api<ReviewPayload>('/api/review/rate', {
      method: 'POST',
      body: JSON.stringify({ cardId: card?.id, rating, updatedAt: card?.updatedAt, durationMs: Date.now() - started.current }),
    }),
    onSuccess: (data) => {
      setUndoId(data.undoId || null)
      setLive(data.done ? 'Sessão em dia.' : 'Próximo cartão.')
      queryClient.setQueryData(['review-next'], data)
    },
  })

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement
      const tag = target.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' || tag === 'AUDIO') return
      if (target.closest('[data-review-audio]')) return
      if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault()
        if (!shown) setShown(true)
        else if (card) rate.mutate(3)
      }
      if (!shown || !card) return
      if (event.key === '1') rate.mutate(1)
      if (event.key === '2') rate.mutate(2)
      if (event.key === '3') rate.mutate(3)
      if (event.key === '4') rate.mutate(4)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [shown, card, rate])

  if (review.isLoading) return <Spinner />
  if (!review.data || review.data.done || !card) {
    return (
      <Empty title="Nada para revisar agora">
        {review.data?.nextDue ? <p>Próximo horário: {formatWhen(review.data.nextDue)}.</p> : <p>Quando houver cartões vencidos ou novos dentro do limite diário, eles aparecem aqui.</p>}
        <Link to="/cartoes/novo" className="mt-4 inline-block text-accent">Criar cartão</Link>
      </Empty>
    )
  }

  return (
    <div className="mx-auto max-w-2xl">
      <p className="text-sm text-muted" aria-live="polite">{live || `${review.data.counts.pending} na fila · ${review.data.counts.newCards} novos · ${review.data.counts.review} revisões · ${review.data.counts.learning} em aprendizado`}</p>
      <article className="mt-4 rounded-3xl border border-line bg-elevated p-8 shadow-card">
        <p className="font-serif text-3xl leading-snug">{card.front}</p>
        {card.imageUrl ? <img src={card.imageUrl} alt="" className="mt-4 max-h-64 rounded-2xl" /> : null}
        {card.audioUrl ? <ReviewAudio key={card.id} src={card.audioUrl} /> : null}
        {shown ? <p className="mt-6 border-t border-line pt-6 text-xl leading-relaxed">{card.back}</p> : null}
      </article>
      <div className="mt-4">
        {shown ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {ratings.map(([key, value, label]) => (
              <Button key={key} variant={value === 1 ? 'danger' : 'primary'} disabled={rate.isPending} onClick={() => rate.mutate(value)}>
                <span className="block">{label}</span>
                <span className="block text-xs font-normal opacity-80">{review.data?.previews?.[key].label}</span>
              </Button>
            ))}
          </div>
        ) : <Button className="w-full" onClick={() => setShown(true)}>Mostrar resposta</Button>}
      </div>
      <p className="mt-3 text-sm text-muted">Espaço revela a resposta e, depois, marca como Bom. As teclas 1 a 4 avaliam a lembrança.</p>
      {undoId ? <button className="mt-2 text-sm text-accent" onClick={() => api<ReviewPayload>('/api/review/undo', { method: 'POST', body: JSON.stringify({ logId: undoId }) }).then((data) => { setUndoId(null); queryClient.setQueryData(['review-next'], data) })}>Desfazer última avaliação</button> : null}
      <div className="mt-4"><Link className="text-sm text-muted" to={`/cartoes/${card.id}`}>Editar cartão</Link></div>
    </div>
  )
}
