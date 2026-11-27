import { FormEvent, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, errorText } from '../lib/api'
import { ICONS, type Category } from '../lib/types'
import { PageTitle } from '../components/Shell'
import { Button, Empty, Field, Modal, inputClass, Spinner, useToast } from '../components/ui'

type Detail = {
  category: Category
  children: Category[]
  notes: Array<{ id: string; title: string; excerpt: string }>
  files: Array<{ id: string; name: string }>
  cards: Array<{ id: string; front: string }>
}

export function Categories() {
  const { id } = useParams()
  const [params, setParams] = useSearchParams()
  const queryClient = useQueryClient()
  const list = useQuery({ queryKey: ['categories', 'all'], queryFn: () => api<{ items: Category[]; tree: Category[] }>('/api/categories?archived=1') })
  const detail = useQuery({ queryKey: ['category', id], queryFn: () => api<Detail>(`/api/categories/${id}`), enabled: Boolean(id) })
  const [query, setQuery] = useState('')
  const toast = useToast()
  const open = params.get('nova') === '1' || params.get('editar') === '1'
  const editing = params.get('editar') === '1' ? detail.data?.category : undefined

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const body = {
      name: data.get('name'),
      description: data.get('description'),
      icon: data.get('icon'),
      color: data.get('color'),
      parentId: data.get('parentId') || null,
      pinned: data.get('pinned') === 'on',
    }
    try {
      if (editing) await api(`/api/categories/${editing.id}`, { method: 'PATCH', body: JSON.stringify(body) })
      else await api('/api/categories', { method: 'POST', body: JSON.stringify(body) })
    } catch (error) {
      toast(errorText(error))
      return
    }
    await queryClient.invalidateQueries({ queryKey: ['categories'] })
    if (id) await queryClient.invalidateQueries({ queryKey: ['category', id] })
    setParams({})
  }

  if (id && detail.isLoading) return <Spinner />
  const category = detail.data?.category
  const filteredNotes = (detail.data?.notes || []).filter((item) => item.title.toLowerCase().includes(query.toLowerCase()) || item.excerpt.toLowerCase().includes(query.toLowerCase()))

  return (
    <div>
      <PageTitle title={category ? category.name : 'Categorias'} action={<Button onClick={() => setParams({ nova: '1' })}>Nova categoria</Button>} />
      {!id ? (
        list.isLoading ? <Spinner /> : list.data?.items.length ? (
          <div className="grid gap-3 md:grid-cols-2">
            {list.data.items.map((item) => (
              <Link key={item.id} to={`/categorias/${item.id}`} className="rounded-2xl border border-line bg-elevated p-4">
                <div className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: item.color }} /><span className="font-semibold">{item.name}</span>{item.archived ? <span className="text-xs text-muted">arquivada</span> : null}</div>
                <p className="mt-2 text-sm text-muted">{item.counts?.notes || 0} notas · {item.counts?.files || 0} arquivos · {item.counts?.cards || 0} cartões</p>
              </Link>
            ))}
          </div>
        ) : <Empty title="Nenhuma categoria">Crie uma para organizar notas, arquivos e cartões. Um conteúdo pode estar em várias.</Empty>
      ) : category ? (
        <div className="space-y-4">
          <p className="text-muted">{category.description}</p>
          <p className="text-sm">{category.counts?.notes || 0} notas · {category.counts?.files || 0} arquivos · {category.counts?.cards || 0} cartões</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="soft" onClick={() => setParams({ editar: '1' })}>Editar</Button>
            <Button variant="ghost" onClick={() => api(`/api/categories/${category.id}`, { method: 'PATCH', body: JSON.stringify({ pinned: !category.pinned }) }).then(() => detail.refetch())}>{category.pinned ? 'Desafixar' : 'Fixar'}</Button>
            <Button variant="ghost" onClick={() => api(`/api/categories/${category.id}`, { method: 'PATCH', body: JSON.stringify({ archived: !category.archived }) }).then(() => { void queryClient.invalidateQueries({ queryKey: ['categories'] }); void detail.refetch() })}>{category.archived ? 'Desarquivar' : 'Arquivar'}</Button>
            <Button variant="danger" onClick={() => api(`/api/categories/${category.id}`, { method: 'DELETE' }).then(() => { void queryClient.invalidateQueries({ queryKey: ['categories'] }); window.history.back() })}>Excluir</Button>
            <Link to={`/notas?nova=1&categoria=${category.id}`}><Button variant="soft">Nota nesta categoria</Button></Link>
          </div>
          <input className={inputClass} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Pesquisar nesta categoria" aria-label="Pesquisar nesta categoria" />
          <div className="grid gap-4 md:grid-cols-3">
            <section><h2 className="mb-2 font-semibold">Notas</h2>{filteredNotes.map((item) => <Link key={item.id} className="block py-1" to={`/notas/${item.id}`}>{item.title}</Link>)}</section>
            <section><h2 className="mb-2 font-semibold">Arquivos</h2>{detail.data?.files.map((item) => <Link key={item.id} className="block py-1" to={`/arquivos/${item.id}`}>{item.name}</Link>)}</section>
            <section><h2 className="mb-2 font-semibold">Cartões</h2>{detail.data?.cards.map((item) => <Link key={item.id} className="block py-1" to={`/cartoes/${item.id}`}>{item.front}</Link>)}</section>
          </div>
        </div>
      ) : <p>Categoria não encontrada.</p>}
      {open ? (
        <Modal title={editing ? 'Editar categoria' : 'Nova categoria'} onClose={() => setParams({})}>
          <form className="space-y-3" onSubmit={save}>
            <Field label="Nome"><input className={inputClass} name="name" required defaultValue={editing?.name} /></Field>
            <Field label="Descrição"><textarea className={inputClass} name="description" defaultValue={editing?.description} /></Field>
            <Field label="Ícone">
              <select className={inputClass} name="icon" defaultValue={editing?.icon || 'folder'}>
                {ICONS.map((icon) => <option key={icon} value={icon}>{icon}</option>)}
              </select>
            </Field>
            <Field label="Cor"><input className="h-10 w-full" name="color" type="color" defaultValue={editing?.color || '#1f6b4a'} /></Field>
            <Field label="Categoria pai">
              <select className={inputClass} name="parentId" defaultValue={editing?.parentId || ''}>
                <option value="">Nenhuma</option>
                {(list.data?.items || []).filter((item) => item.id !== editing?.id).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </Field>
            <label className="flex gap-2 text-sm"><input type="checkbox" name="pinned" defaultChecked={editing?.pinned} /> Fixar</label>
            <Button>Salvar</Button>
          </form>
        </Modal>
      ) : null}
    </div>
  )
}
