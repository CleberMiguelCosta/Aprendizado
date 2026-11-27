import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import type { CardItem, Category, NoteSummary, StudyFile } from '../lib/types'
import { PageTitle } from '../components/Shell'
import { Empty } from '../components/ui'

type Pins = {
  categories: Category[]
  notes: NoteSummary[]
  files: StudyFile[]
  cards: CardItem[]
  snippets: Array<{ id: string; kind: string; targetId: string; title: string; excerpt: string }>
  markers: Array<{ id: string; fileId: string; fileName: string; timeSec: number; label: string; note: string }>
}

export function Pinned() {
  const queryClient = useQueryClient()
  const pins = useQuery({ queryKey: ['pins'], queryFn: () => api<Pins>('/api/pins') })
  const data = pins.data
  const empty = data && !data.categories.length && !data.notes.length && !data.files.length && !data.cards.length && !data.snippets.length && !data.markers.length
  return (
    <div>
      <PageTitle title="Conteúdos fixados" />
      {pins.isLoading ? <p>Carregando…</p> : null}
      {empty ? <Empty title="Nada fixado">Fixe uma categoria, nota, arquivo, cartão ou um trecho para voltar direto a ele.</Empty> : null}
      {data ? (
        <div className="grid gap-6 md:grid-cols-2">
          <section><h2 className="font-serif text-2xl">Categorias</h2>{data.categories.map((item) => <Link key={item.id} className="block py-1" to={`/categorias/${item.id}`}>{item.name}</Link>)}</section>
          <section><h2 className="font-serif text-2xl">Notas</h2>{data.notes.map((item) => <Link key={item.id} className="block py-1" to={`/notas/${item.id}`}>{item.title}</Link>)}</section>
          <section><h2 className="font-serif text-2xl">Arquivos</h2>{data.files.map((item) => <Link key={item.id} className="block py-1" to={`/arquivos/${item.id}`}>{item.name}</Link>)}</section>
          <section><h2 className="font-serif text-2xl">Cartões</h2>{data.cards.map((item) => <Link key={item.id} className="block py-1" to={`/cartoes/${item.id}`}>{item.front}</Link>)}</section>
          <section className="md:col-span-2">
            <h2 className="font-serif text-2xl">Trechos</h2>
            {data.snippets.map((item) => (
              <div key={item.id} className="mt-2 flex justify-between gap-3 rounded-2xl border border-line p-3">
                <Link to={item.kind === 'text' ? `/notas/${item.targetId}` : `/arquivos/${item.targetId}`}>{item.excerpt}</Link>
                <button className="text-sm text-muted" onClick={() => api(`/api/pins/${item.id}`, { method: 'DELETE' }).then(() => queryClient.invalidateQueries({ queryKey: ['pins'] }))}>Remover</button>
              </div>
            ))}
            {data.markers.map((item) => <Link key={item.id} className="mt-2 block" to={`/arquivos/${item.fileId}`}>{item.fileName} · {item.label} {item.note}</Link>)}
          </section>
        </div>
      ) : null}
    </div>
  )
}
