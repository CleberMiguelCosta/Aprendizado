import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, ApiError, errorText } from '../lib/api'
import { apiUrl } from '../lib/config'
import type { Category, NoteDetail, NoteSummary } from '../lib/types'
import { formatWhen } from '../lib/types'
import { RichEditor } from '../components/Editor'
import { PageTitle } from '../components/Shell'
import { Button, Empty, Field, inputClass, Spinner } from '../components/ui'
import { useToast } from '../components/ui'
import { Assist } from './Assist'

export function Notes() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [q, setQ] = useState('')
  const notes = useQuery({
    queryKey: ['notes', q],
    queryFn: () => api<{ items: NoteSummary[] }>(`/api/notes?q=${encodeURIComponent(q)}`),
  })
  const creating = useRef(false)

  async function create(categoryId?: string) {
    if (creating.current) return
    creating.current = true
    const note = await api<NoteDetail>('/api/notes', {
      method: 'POST',
      body: JSON.stringify({ title: 'Sem título', categoryIds: categoryId ? [categoryId] : [] }),
    })
    navigate(`/notas/${note.id}`)
  }

  useEffect(() => {
    if (params.get('nova') === '1') void create(params.get('categoria') || undefined)
  }, [params])

  return (
    <div>
      <PageTitle title="Notas" action={<Button onClick={() => create()}>Nova nota</Button>} />
      <input className={`${inputClass} mb-4`} value={q} onChange={(event) => setQ(event.target.value)} placeholder="Pesquisar nas notas" aria-label="Pesquisar nas notas" />
      {notes.isLoading ? <Spinner /> : null}
      {notes.data && !notes.data.items.length ? <Empty title="Nenhuma nota">Escreva a primeira. Ela fica salva na sua conta.</Empty> : null}
      <div className="grid gap-3">
        {notes.data?.items.map((note) => (
          <Link key={note.id} to={`/notas/${note.id}`} className="rounded-2xl border border-line bg-elevated px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-semibold">{note.title}</h2>
              <span className="text-xs text-muted">{formatWhen(note.updatedAt)}</span>
            </div>
            <p className="mt-1 line-clamp-2 text-sm text-muted">{note.excerpt || 'Nota vazia'}</p>
          </Link>
        ))}
      </div>
    </div>
  )
}

export function NotePage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const queryClient = useQueryClient()
  const note = useQuery({ queryKey: ['note', id], queryFn: () => api<NoteDetail>(`/api/notes/${id}`) })
  const categories = useQuery({ queryKey: ['categories', 'all'], queryFn: () => api<{ items: Category[] }>('/api/categories?archived=1') })
  const [title, setTitle] = useState('')
  const [content, setContent] = useState<object | null>(null)
  const [tags, setTags] = useState('')
  const [categoryIds, setCategoryIds] = useState<string[]>([])
  const [linkIds, setLinkIds] = useState<string[]>([])
  const [comment, setComment] = useState('')
  const [status, setStatus] = useState('Salvo')
  const [conflict, setConflict] = useState(false)
  const version = useRef(1)
  const ready = useRef(false)
  const timer = useRef<number>()

  useEffect(() => {
    void api('/api/access', { method: 'POST', body: JSON.stringify({ type: 'note', id }) }).catch(() => undefined)
  }, [id])

  useEffect(() => {
    if (!note.data || ready.current) return
    ready.current = true
    setTitle(note.data.title)
    setContent(note.data.content)
    setTags(note.data.tags.join(', '))
    setCategoryIds(note.data.categories.map((item) => item.id))
    setLinkIds(note.data.links.map((item) => item.id))
    version.current = note.data.version
  }, [note.data])

  async function save(force = false) {
    if (!content) return
    setStatus('Salvando…')
    try {
      const updated = await api<NoteDetail>(`/api/notes/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          version: version.current,
          force,
          title: title.trim() || 'Sem título',
          content,
          tags: tags.split(',').map((item) => item.trim()).filter(Boolean),
          categoryIds,
          linkedNoteIds: linkIds,
        }),
      })
      version.current = updated.version
      setConflict(false)
      setStatus('Salvo')
      queryClient.setQueryData(['note', id], updated)
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setConflict(true)
        setStatus('Conflito')
      } else {
        setStatus('Falha ao salvar')
        toast(errorText(error))
      }
    }
  }

  useEffect(() => {
    if (!ready.current || conflict) return
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void save(), 800)
    return () => window.clearTimeout(timer.current)
  }, [title, content, tags, categoryIds, linkIds])

  const remove = useMutation({
    mutationFn: () => api(`/api/notes/${id}`, { method: 'DELETE' }),
    onSuccess: () => navigate('/notas'),
  })

  async function uploadImage(file: File) {
    const body = new FormData()
    body.append('file', file)
    body.append('kind', 'image')
    const saved = await api<{ id: string }>('/api/files', { method: 'POST', body })
    return apiUrl(`/api/files/${saved.id}/content`)
  }

  async function pinSnippet() {
    const excerpt = window.getSelection()?.toString().trim()
    if (!excerpt) return toast('Selecione um trecho na nota.')
    await api('/api/pins', { method: 'POST', body: JSON.stringify({ kind: 'text', targetId: id, excerpt, title }) })
    toast('Trecho fixado.')
  }

  if (note.isLoading || !content) return <Spinner />
  if (note.isError || !note.data) return <p>Nota não encontrada.</p>

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <input className="w-full max-w-xl bg-transparent font-serif text-4xl outline-none" value={title} onChange={(event) => setTitle(event.target.value)} aria-label="Título" />
        <div className="flex items-center gap-2 text-sm text-muted">
          <span aria-live="polite">{status}</span>
          <Button variant="ghost" onClick={() => api(`/api/notes/${id}`, { method: 'PATCH', body: JSON.stringify({ version: version.current, pinned: !note.data?.pinned }) }).then(() => note.refetch())}>{note.data.pinned ? 'Desafixar' : 'Fixar'}</Button>
          <Button variant="danger" onClick={() => remove.mutate()}>Excluir</Button>
        </div>
      </div>
      {conflict ? (
        <div className="rounded-2xl border border-warn bg-elevated p-3 text-sm" role="alert">
          Esta nota foi alterada em outro lugar.
          <div className="mt-2 flex gap-2">
            <Button variant="soft" onClick={() => { ready.current = false; setConflict(false); void note.refetch() }}>Recarregar</Button>
            <Button onClick={() => save(true)}>Substituir a versão salva</Button>
          </div>
        </div>
      ) : null}
      <RichEditor key={id} initial={content} onChange={setContent} onUploadImage={uploadImage} />
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Categorias">
          <div className="max-h-40 space-y-1 overflow-auto rounded-xl border border-line p-2">
            {(categories.data?.items || []).map((category) => (
              <label key={category.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={categoryIds.includes(category.id)} onChange={(event) => setCategoryIds(event.target.checked ? [...categoryIds, category.id] : categoryIds.filter((item) => item !== category.id))} />
                {category.name}
              </label>
            ))}
          </div>
        </Field>
        <Field label="Tags, separadas por vírgula"><input className={inputClass} value={tags} onChange={(event) => setTags(event.target.value)} /></Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="soft" onClick={pinSnippet}>Fixar trecho selecionado</Button>
        <Button variant="ghost" onClick={() => {
          const excerpt = window.getSelection()?.toString().trim()
          if (!excerpt) return toast('Selecione o texto que vai virar a pergunta.')
          navigate('/cartoes/novo', { state: { front: excerpt, sourceNoteId: id, categoryIds } })
        }}>Criar cartão da seleção</Button>
      </div>
      <Assist sourceType="note" sourceId={id} />
      <section className="rounded-3xl border border-line bg-elevated p-4">
        <h2 className="font-serif text-2xl">Comentários</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {note.data.comments.map((item) => (
            <li key={item.id} className="flex justify-between gap-3 border-b border-line py-2">
              <span>{item.body}</span>
              <button className="text-muted" onClick={() => api(`/api/notes/${id}/comments/${item.id}`, { method: 'DELETE' }).then(() => note.refetch())}>Remover</button>
            </li>
          ))}
        </ul>
        <form className="mt-3 flex gap-2" onSubmit={(event) => { event.preventDefault(); void api(`/api/notes/${id}/comments`, { method: 'POST', body: JSON.stringify({ body: comment }) }).then(() => { setComment(''); void note.refetch() }) }}>
          <input className={inputClass} value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Comentário pessoal" aria-label="Comentário" />
          <Button>Salvar</Button>
        </form>
        {note.data.backlinks.length ? <p className="mt-3 text-sm text-muted">Notas que apontam para esta: {note.data.backlinks.map((item) => item.title).join(', ')}</p> : null}
        <p className="mt-2 text-xs text-muted">Criada em {formatWhen(note.data.createdAt)} · atualizada em {formatWhen(note.data.updatedAt)}</p>
      </section>
    </div>
  )
}
