import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api, errorText } from '../lib/api'
import type { CardItem, Category, NoteSummary, StudyFile } from '../lib/types'
import { PageTitle } from '../components/Shell'
import { Empty, inputClass, Spinner } from '../components/ui'

type Result = {
  notes: NoteSummary[]
  files: Array<StudyFile & { transcriptMatch?: boolean }>
  cards: CardItem[]
  categories: Category[]
  tags: Array<{ id: string; name: string }>
}

export function SearchPage() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') || ''
  const type = params.get('type') || ''
  const categoryId = params.get('categoryId') || ''
  const from = params.get('from') || ''
  const to = params.get('to') || ''
  const [draft, setDraft] = useState(q)
  const categories = useQuery({ queryKey: ['categories'], queryFn: () => api<{ items: Category[] }>('/api/categories') })
  const result = useQuery({
    queryKey: ['search', q, type, categoryId, from, to],
    enabled: q.trim().length > 0,
    queryFn: () => api<Result>(`/api/search?q=${encodeURIComponent(q)}&type=${type}&categoryId=${categoryId}&from=${from}&to=${to}`),
  })

  function update(next: Record<string, string>) {
    const merged = new URLSearchParams(params)
    Object.entries(next).forEach(([key, value]) => value ? merged.set(key, value) : merged.delete(key))
    setParams(merged)
  }

  return (
    <div>
      <PageTitle title="Busca" />
      <form className="grid gap-3 md:grid-cols-4" onSubmit={(event) => { event.preventDefault(); update({ q: draft }) }}>
        <input className={`${inputClass} md:col-span-2`} value={draft} onChange={(event) => setDraft(event.target.value)} aria-label="Termo" />
        <select className={inputClass} value={type} onChange={(event) => update({ type: event.target.value })} aria-label="Tipo">
          <option value="">Tudo</option>
          <option value="note">Notas</option>
          <option value="file">Arquivos</option>
          <option value="transcript">Transcrições</option>
          <option value="card">Cartões</option>
          <option value="category">Categorias</option>
          <option value="tag">Tags</option>
        </select>
        <select className={inputClass} value={categoryId} onChange={(event) => update({ categoryId: event.target.value })} aria-label="Categoria">
          <option value="">Todas as categorias</option>
          {categories.data?.items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <input className={inputClass} type="date" value={from} onChange={(event) => update({ from: event.target.value })} aria-label="De" />
        <input className={inputClass} type="date" value={to} onChange={(event) => update({ to: event.target.value })} aria-label="Até" />
      </form>
      {!q ? <p className="mt-6 text-muted">Digite um termo. A busca olha títulos, descrições e o texto indexado.</p> : null}
      {result.isLoading ? <Spinner /> : null}
      {result.isError ? <p className="mt-4 text-sm text-danger" role="alert">{errorText(result.error)}</p> : null}
      {result.data ? (
        <div className="mt-6 space-y-6">
          <Group title="Notas" empty={!result.data.notes.length}>{result.data.notes.map((item) => <Link key={item.id} className="block py-1" to={`/notas/${item.id}`}>{item.title}</Link>)}</Group>
          <Group title="Arquivos e transcrições" empty={!result.data.files.length}>{result.data.files.map((item) => <Link key={item.id} className="block py-1" to={`/arquivos/${item.id}`}>{item.name}{item.transcriptMatch ? ' · transcrição' : ''}</Link>)}</Group>
          <Group title="Cartões" empty={!result.data.cards.length}>{result.data.cards.map((item) => <Link key={item.id} className="block py-1" to={`/cartoes/${item.id}`}>{item.front}</Link>)}</Group>
          <Group title="Categorias" empty={!result.data.categories.length}>{result.data.categories.map((item) => <Link key={item.id} className="block py-1" to={`/categorias/${item.id}`}>{item.name}</Link>)}</Group>
          <Group title="Tags" empty={!result.data.tags.length}>{result.data.tags.map((item) => <Link key={item.id} className="block py-1" to={`/busca?q=${encodeURIComponent(item.name)}&type=tag`}>{item.name}</Link>)}</Group>
        </div>
      ) : null}
    </div>
  )
}

function Group({ title, empty, children }: { title: string; empty: boolean; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="font-serif text-2xl">{title}</h2>
      {empty ? <Empty title="Nenhum resultado neste grupo" /> : <div className="mt-2">{children}</div>}
    </section>
  )
}
