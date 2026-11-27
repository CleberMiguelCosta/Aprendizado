import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '../lib/api'
import { formatDay, formatDuration } from '../lib/types'
import { PageTitle } from '../components/Shell'
import { Empty, Panel, Spinner } from '../components/ui'

type StatsData = {
  totalReviews: number
  successRate: number | null
  retentionRate: number | null
  studyByDay: Array<{ day: string; seconds: number }>
  retentionByDay: Array<{ day: string; reviews: number; rate: number | null }>
  calendar: Array<{ day: string; reviews: number; seconds: number }>
  mostReviewed: Array<{ id: string; front: string; count: number }>
  hardest: Array<{ id: string; front: string; lapses: number; difficulty: number }>
  categories: Array<{ id: string; name: string; color: string; reviews: number }>
}

function RetentionChart({ points }: { points: Array<{ day: string; percent: number }> }) {
  const width = 640
  const height = 180
  const coords = points.map((point, index) => {
    const x = points.length === 1 ? width / 2 : (index / (points.length - 1)) * width
    const y = height - 12 - (point.percent / 100) * (height - 24)
    return `${x},${y}`
  })
  return <svg viewBox={`0 0 ${width} ${height}`} className="h-52 w-full" role="img" aria-label="Retenção"><polyline fill="none" stroke="#1f6b4a" strokeWidth="3" points={coords.join(' ')} /></svg>
}

function StudyBars({ points }: { points: Array<{ day: string; minutes: number }> }) {
  const max = Math.max(1, ...points.map((point) => point.minutes))
  return (
    <div className="flex h-52 items-end gap-1" aria-label="Minutos de estudo por dia">
      {points.map((point) => <div key={point.day} title={`${point.day}: ${point.minutes} min`} className="min-h-1 flex-1 rounded-t bg-accentStrong" style={{ height: `${Math.max(4, (point.minutes / max) * 100)}%` }} />)}
    </div>
  )
}

function percent(value: number | null) {
  return value === null ? '—' : `${Math.round(value * 100)}%`
}

export function Stats() {
  const [days, setDays] = useState(30)
  const stats = useQuery({ queryKey: ['stats', days], queryFn: () => api<StatsData>(`/api/stats?days=${days}`) })
  if (stats.isLoading) return <Spinner />
  if (!stats.data) return <p>Não foi possível carregar as estatísticas.</p>
  const data = stats.data
  const retention = data.retentionByDay.filter((item) => item.rate !== null).map((item) => ({ day: formatDay(item.day), percent: Math.round((item.rate || 0) * 100) }))
  const study = data.studyByDay.map((item) => ({ day: formatDay(item.day), minutes: Math.round(item.seconds / 60) }))
  return (
    <div>
      <PageTitle title="Estatísticas" action={<select className="rounded-full border border-line bg-elevated px-3 py-2" value={days} onChange={(event) => setDays(Number(event.target.value))} aria-label="Período"><option value={7}>7 dias</option><option value={30}>30 dias</option><option value={90}>90 dias</option><option value={365}>1 ano</option></select>} />
      <div className="grid gap-3 md:grid-cols-3">
        <Panel><p className="text-sm text-muted">Revisões</p><p className="font-serif text-3xl">{data.totalReviews}</p></Panel>
        <Panel><p className="text-sm text-muted">Bom ou fácil</p><p className="font-serif text-3xl">{percent(data.successRate)}</p></Panel>
        <Panel><p className="text-sm text-muted">Retenção, sem “Novamente”</p><p className="font-serif text-3xl">{percent(data.retentionRate)}</p></Panel>
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel>
          <h2 className="mb-3 font-serif text-2xl">Retenção</h2>
          {retention.length ? <RetentionChart points={retention} /> : <Empty title="Sem revisões no período" />}
        </Panel>
        <Panel>
          <h2 className="mb-3 font-serif text-2xl">Tempo de estudo</h2>
          <StudyBars points={study} />
        </Panel>
      </div>
      <section className="mt-6">
        <h2 className="mb-3 font-serif text-2xl">Calendário</h2>
        <div className="grid grid-cols-7 gap-1">
          {data.calendar.map((day) => {
            const active = day.reviews > 0 || day.seconds >= 30
            const strong = day.reviews >= 15 || day.seconds >= 3600
            return <div key={day.day} title={`${formatDay(day.day)} · ${day.reviews} revisões · ${formatDuration(day.seconds)}`} className={`aspect-square rounded-md ${strong ? 'bg-accentStrong' : active ? 'bg-accent' : 'bg-line'}`} />
          })}
        </div>
      </section>
      <div className="mt-6 grid gap-6 md:grid-cols-3">
        <List title="Mais revisados" items={data.mostReviewed.map((item) => ({ id: item.id, label: item.front, meta: `${item.count}` }))} />
        <List title="Mais lapsos" items={data.hardest.map((item) => ({ id: item.id, label: item.front, meta: `${item.lapses}` }))} />
        <section>
          <h2 className="font-serif text-2xl">Categorias</h2>
          {data.categories.length ? data.categories.map((item) => <Link key={item.id} to={`/categorias/${item.id}`} className="mt-2 flex justify-between"><span>{item.name}</span><span>{item.reviews}</span></Link>) : <p className="mt-2 text-sm text-muted">Sem atividade neste período.</p>}
        </section>
      </div>
    </div>
  )
}

function List({ title, items }: { title: string; items: Array<{ id: string; label: string; meta: string }> }) {
  return (
    <section>
      <h2 className="font-serif text-2xl">{title}</h2>
      {items.length ? items.map((item) => <Link key={item.id} to={`/cartoes/${item.id}`} className="mt-2 flex justify-between gap-3"><span className="truncate">{item.label}</span><span>{item.meta}</span></Link>) : <p className="mt-2 text-sm text-muted">Ainda não há dados.</p>}
    </section>
  )
}
