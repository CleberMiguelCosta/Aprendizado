import { useCallback, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { ApiError, api, errorText } from '../lib/api'
import { apiUrl } from '../lib/config'
import { clock, formatBytes, formatWhen, type StudyFile } from '../lib/types'
import { AudioPlayer } from '../components/AudioPlayer'
import { PageTitle } from '../components/Shell'
import { Button, Empty, Field, inputClass, Spinner, useToast } from '../components/ui'
import { Assist } from './Assist'

export function Files({ audio = false }: { audio?: boolean }) {
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  const queryClient = useQueryClient()
  const files = useQuery({
    queryKey: ['files', audio],
    queryFn: () => api<{ items: StudyFile[] }>(audio ? '/api/files?audio=1' : '/api/files'),
  })

  function upload(list: FileList | null) {
    const file = list?.[0]
    if (!file) return
    setError('')
    const body = new FormData()
    body.append('file', file)
    const xhr = new XMLHttpRequest()
    xhr.open('POST', apiUrl('/api/files'))
    xhr.withCredentials = true
    xhr.setRequestHeader('x-requested-with', 'aprendizado')
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) setProgress(event.loaded / event.total)
    }
    xhr.onload = () => {
      setProgress(null)
      const data = JSON.parse(xhr.responseText || '{}')
      if (xhr.status >= 200 && xhr.status < 300) {
        void queryClient.invalidateQueries({ queryKey: ['files'] })
      } else setError(data.message || 'Falha no envio.')
    }
    xhr.onerror = () => {
      setProgress(null)
      setError('Falha no envio.')
    }
    xhr.send(body)
  }

  return (
    <div>
      <PageTitle title={audio ? 'Áudio' : 'Arquivos'} />
      <label className="mb-4 block cursor-pointer rounded-3xl border border-dashed border-line bg-elevated px-6 py-8 text-center">
        <span className="font-semibold">Enviar {audio ? 'áudio' : 'arquivo'}</span>
        <p className="mt-1 text-sm text-muted">{audio ? 'MP3, WAV, M4A ou OGG.' : 'TXT, MD, PDF, DOCX, MP3, WAV, M4A ou OGG.'}</p>
        <input className="sr-only" type="file" accept={audio ? 'audio/*' : undefined} onChange={(event) => upload(event.target.files)} />
      </label>
      {progress !== null ? <p className="mb-3 text-sm" role="status">Enviando {Math.round(progress * 100)}%</p> : null}
      {error ? <p className="mb-3 text-sm text-danger" role="alert">{error}</p> : null}
      {files.isLoading ? <Spinner /> : null}
      {files.data && !files.data.items.length ? <Empty title={audio ? 'Nenhum áudio' : 'Nenhum arquivo'}>O envio fica guardado na sua conta.</Empty> : null}
      <div className="grid gap-3">
        {files.data?.items.map((file) => (
          <Link key={file.id} to={`/arquivos/${file.id}`} className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-elevated px-4 py-3">
            <span>
              <span className="block font-semibold">{file.name}</span>
              <span className="text-sm text-muted">{formatBytes(file.size)} · {formatWhen(file.createdAt)}</span>
            </span>
            {file.audio ? <span className="text-xs text-accent">Áudio</span> : null}
          </Link>
        ))}
      </div>
    </div>
  )
}

export function FilePage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const queryClient = useQueryClient()
  const file = useQuery({ queryKey: ['file', id], queryFn: () => api<StudyFile>(`/api/files/${id}`) })
  const preview = useQuery({ queryKey: ['preview', id], queryFn: () => api<{ kind: string; text: string; html: string }>(`/api/files/${id}/preview`) })
  const [find, setFind] = useState('')
  const [markerNote, setMarkerNote] = useState('')
  const saveProgress = useCallback((position: number, duration: number) => {
    void api(`/api/files/${id}/progress`, { method: 'POST', body: JSON.stringify({ positionSec: position, durationSec: duration }) }).catch(() => undefined)
  }, [id])

  if (file.isLoading) return <Spinner />
  if (file.isError || !file.data) return <p>Arquivo não encontrado.</p>
  const current = file.data
  const transcript = current.transcript
  const transcriptQuery = find.trim().toLowerCase()
  const transcriptHit = transcript?.text && transcriptQuery ? transcript.text.toLowerCase().includes(transcriptQuery) : false

  return (
    <div className="space-y-4">
      <PageTitle
        title={current.name}
        action={<div className="flex gap-2">
          <a href={apiUrl(`/api/files/${id}/content?download=1`)}><Button variant="soft">Baixar</Button></a>
          <Button variant="ghost" onClick={() => api(`/api/files/${id}`, { method: 'PATCH', body: JSON.stringify({ pinned: !current.pinned }) }).then(() => file.refetch())}>{current.pinned ? 'Desafixar' : 'Fixar'}</Button>
          <Button variant="danger" onClick={() => api(`/api/files/${id}`, { method: 'DELETE' }).then(() => navigate('/arquivos'))}>Excluir</Button>
        </div>}
      />
      <p className="text-sm text-muted">{formatBytes(current.size)} · {current.mimeType}</p>
      <Field label="Descrição">
        <textarea className={inputClass} defaultValue={current.description} onBlur={(event) => api(`/api/files/${id}`, { method: 'PATCH', body: JSON.stringify({ description: event.target.value }) })} />
      </Field>
      <Field label="Anotação">
        <textarea className={inputClass} defaultValue={current.annotation || ''} onBlur={(event) => api(`/api/files/${id}`, { method: 'PATCH', body: JSON.stringify({ annotation: event.target.value }) })} />
      </Field>
      {current.audio ? (
        <AudioPlayer src={apiUrl(`/api/files/${id}/content`)} startAt={current.progress?.positionSec || 0} onProgress={saveProgress} />
      ) : null}
      {current.audio ? (
        <section className="space-y-3 rounded-3xl border border-line bg-elevated p-4">
          <h2 className="font-serif text-2xl">Marcadores</h2>
          <form className="flex gap-2" onSubmit={(event) => {
            event.preventDefault()
            const audio = document.querySelector('audio')
            void api(`/api/files/${id}/markers`, { method: 'POST', body: JSON.stringify({ timeSec: audio?.currentTime || 0, note: markerNote, label: clock(audio?.currentTime || 0) }) }).then(() => { setMarkerNote(''); void file.refetch() })
          }}>
            <input className={inputClass} value={markerNote} onChange={(event) => setMarkerNote(event.target.value)} placeholder="Nota neste momento" aria-label="Nota do marcador" />
            <Button>Marcar</Button>
          </form>
          <ul className="space-y-2 text-sm">
            {current.markers?.map((marker) => (
              <li key={marker.id} className="flex items-start justify-between gap-3">
                <button type="button" className="text-left" onClick={() => { const audio = document.querySelector('audio'); if (audio) audio.currentTime = marker.timeSec }}>
                  <span className="font-semibold">{clock(marker.timeSec)}</span> {marker.note || marker.label}
                </button>
                <button className="text-muted" onClick={() => api(`/api/files/${id}/markers/${marker.id}`, { method: 'DELETE' }).then(() => file.refetch())}>Remover</button>
              </li>
            ))}
          </ul>
          <div className="border-t border-line pt-3">
            <h3 className="font-semibold">Transcrição</h3>
            {transcript?.status === 'PROCESSING' ? <p className="text-sm" role="status">A transcrição está em andamento.</p> : null}
            {transcript?.status === 'FAILED' ? <p className="text-sm text-danger">{transcript.error}</p> : null}
            {transcript?.status === 'READY' ? (
              <div className="mt-2">
                <input className={inputClass} value={find} onChange={(event) => setFind(event.target.value)} placeholder="Pesquisar na transcrição" aria-label="Pesquisar na transcrição" />
                <p className="mt-2 whitespace-pre-wrap text-sm">{transcript.text || 'A transcrição voltou vazia.'}</p>
                {transcriptQuery ? <p className="mt-1 text-xs text-muted">{transcriptHit ? 'Trecho encontrado.' : 'Nenhuma ocorrência.'}</p> : null}
                <Button className="mt-2" variant="soft" onClick={() => {
                  const selection = window.getSelection()?.toString().trim() || transcript.text.slice(0, 280)
                  navigate('/cartoes/novo', { state: { front: selection, sourceFileId: id } })
                }}>Criar cartão da seleção</Button>
              </div>
            ) : null}
            <Button className="mt-3" onClick={() => {
              void api<{ configured: boolean; message?: string; status: string }>(`/api/files/${id}/transcribe`, { method: 'POST' }).then((result) => {
                if (!result.configured) toast(result.message || 'Transcrição não configurada.')
                else {
                  toast('Transcrição iniciada.')
                  window.setTimeout(() => void file.refetch(), 2000)
                }
              }).catch((error) => toast(errorText(error)))
            }}>Transcrever áudio</Button>
          </div>
        </section>
      ) : null}
      {preview.data?.kind === 'pdf' ? <iframe title={current.name} className="h-[70vh] w-full rounded-3xl border border-line" src={apiUrl(`/api/files/${id}/content`)} /> : null}
      {preview.data?.kind === 'html' ? <div className="markdown rounded-3xl border border-line bg-elevated p-5" dangerouslySetInnerHTML={{ __html: preview.data.html }} /> : null}
      {preview.data?.kind === 'text' && current.name.toLowerCase().endsWith('.md') ? <div className="markdown rounded-3xl border border-line bg-elevated p-5" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(marked.parse(preview.data.text || '', { async: false }) as string) }} /> : null}
      {preview.data?.kind === 'text' && !current.name.toLowerCase().endsWith('.md') ? <pre className="whitespace-pre-wrap rounded-3xl border border-line bg-elevated p-5 text-sm">{preview.data.text}</pre> : null}
      {preview.data?.kind === 'pdf' && !preview.data.text ? <p className="text-sm text-muted">Não foi possível extrair texto deste PDF. O arquivo original continua disponível para leitura e download.</p> : null}
      {!current.audio ? <Assist sourceType="file" sourceId={id} /> : <Assist sourceType="file" sourceId={id} />}
      <p className="text-xs text-muted">Enviado em {formatWhen(current.createdAt)}</p>
      <button className="text-sm text-muted" onClick={() => queryClient.invalidateQueries({ queryKey: ['file', id] })}>Atualizar</button>
    </div>
  )
}
