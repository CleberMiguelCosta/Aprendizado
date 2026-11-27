import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '../lib/api'
import { formatDay, formatDuration } from '../lib/types'
import { Button, Empty, Panel, Spinner } from '../components/ui'
import { PageTitle } from '../components/Shell'

type DashboardData = {
  counts: { notes: number; files: number; cards: number; categories: number }
  pendingReviews: number
  pendingBreakdown: { learning: number; review: number; newCards: number }
  memorized: number
  streak: number
  studySecondsToday: number
  studySecondsTotal: number
  retention: Array<{ day: string; reviews: number; rate: number | null }>
  recent: Array<{ type: 'note' | 'file' | 'audio' | 'card'; id: string; title: string; at: string }>
}

const href = { note: '/notas/', file: '/arquivos/', audio: '/arquivos/', card: '/cartoes/' }

function RetentionChart({ points }: { points: Array<{ day: string; percent: number }> }) {
  const width = 640
  const height = 180
  const coords = points.map((point, index) => {
    const x = points.length === 1 ? width / 2 : (index / (points.length - 1)) * width
    const y = height - 12 - (point.percent / 100) * (height - 24)
    return `${x},${y}`
  })
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-56 w-full" role="img" aria-label="Evolução da retenção em porcentagem">
      <polyline fill="none" stroke="#1f6b4a" strokeWidth="3" points={coords.join(' ')} />
    </svg>
  )
}

export function Dashboard() {
  const dashboard = useQuery({ queryKey: ['dashboard'], queryFn: () => api<DashboardData>('/api/dashboard') })
  if (dashboard.isLoading) return <Spinner />
  if (dashboard.isError || !dashboard.data) return <p>Não foi possível carregar o painel.</p>
  const data = dashboard.data
  const points = data.retention.filter((item) => item.rate !== null).map((item) => ({ day: formatDay(item.day), percent: Math.round((item.rate || 0) * 100) }))
  const cards = [
    ['Conteúdos', data.counts.notes + data.counts.files + data.counts.cards],
    ['Revisões de hoje', data.pendingReviews],
    ['Cartões memorizados', data.memorized],
    ['Sequência', `${data.streak} dia${data.streak === 1 ? '' : 's'}`],
    ['Tempo hoje', formatDuration(data.studySecondsToday)],
    ['Tempo total', formatDuration(data.studySecondsTotal)],
  ]
  return (
    <div>
      <PageTitle
        title="Continuar de onde parou"
        action={<div className="flex gap-2"><Link to="/notas"><Button variant="soft">Nova nota</Button></Link><Link to="/revisar"><Button>Revisar</Button></Link></div>}
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(([label, value]) => (
          <Panel key={String(label)}>
            <p className="text-sm text-muted">{label}</p>
            <p className="mt-2 font-serif text-3xl">{value}</p>
          </Panel>
        ))}
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Panel>
          <h2 className="font-serif text-2xl">Retenção</h2>
          <p className="mb-4 text-sm text-muted">Proporção de revisões que não foram “Novamente”, nos últimos 14 dias.</p>
          {points.length ? <RetentionChart points={points} /> : <Empty title="Sem revisões ainda">O gráfico aparece depois da primeira sessão real.</Empty>}
        </Panel>
        <Panel>
          <h2 className="font-serif text-2xl">Fila de hoje</h2>
          <ul className="mt-3 space-y-2 text-sm">
            <li>{data.pendingBreakdown.learning} em aprendizado vencido</li>
            <li>{data.pendingBreakdown.review} revisões dentro do limite diário</li>
            <li>{data.pendingBreakdown.newCards} cartões novos disponíveis</li>
          </ul>
          <Link to="/revisar" className="mt-4 inline-block text-accent">Começar sessão</Link>
        </Panel>
      </div>
      <section className="mt-8">
        <h2 className="mb-3 font-serif text-2xl">Continuar aprendendo</h2>
        {data.recent.length ? (
          <div className="grid gap-3 md:grid-cols-2">
            {data.recent.map((item) => (
              <Link key={`${item.type}-${item.id}`} to={`${href[item.type]}${item.id}`} className="rounded-2xl border border-line bg-elevated px-4 py-3">
                <p className="text-xs uppercase tracking-wide text-muted">{item.type === 'note' ? 'Nota' : item.type === 'card' ? 'Cartão' : item.type === 'audio' ? 'Áudio' : 'Arquivo'}</p>
                <p className="truncate font-semibold">{item.title}</p>
              </Link>
            ))}
          </div>
        ) : <Empty title="Nada aberto ainda">Crie uma nota, envie um arquivo ou cadastre um cartão.</Empty>}
      </section>
    </div>
  )
}
