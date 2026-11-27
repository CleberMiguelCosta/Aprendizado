import { FormEvent, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, errorText } from '../lib/api'
import { apiUrl } from '../lib/config'
import { applyTheme } from '../lib/theme'
import type { Settings as SettingsType } from '../lib/types'
import { formatWhen } from '../lib/types'
import { PageTitle } from '../components/Shell'
import { Button, Field, Panel, inputClass, useToast } from '../components/ui'

const zones = ['America/Sao_Paulo', 'America/Manaus', 'America/Fortaleza', 'America/Recife', 'America/Belem', 'America/Cuiaba', 'America/Rio_Branco', 'America/Noronha', 'UTC', 'Europe/Lisbon']

type Payload = {
  settings: SettingsType
  integrations: {
    storage: string
    registrationOpen: boolean
    ai: { configured: boolean; model: string; baseUrl: string; message: string }
    transcription: { configured: boolean; model: string; message: string }
  }
}

export function Settings() {
  const toast = useToast()
  const queryClient = useQueryClient()
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api<Payload>('/api/settings') })
  const activity = useQuery({ queryKey: ['activity'], queryFn: () => api<{ items: Array<{ id: string; summary: string; createdAt: string }> }>('/api/activity') })
  const [error, setError] = useState('')
  const current = settings.data

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    try {
      const saved = await api<Payload>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          theme: data.get('theme'),
          timezone: data.get('timezone'),
          dailyNewCardLimit: Number(data.get('dailyNewCardLimit')),
          dailyReviewLimit: Number(data.get('dailyReviewLimit')),
          requestRetention: Number(data.get('requestRetention')),
          maximumInterval: Number(data.get('maximumInterval')),
        }),
      })
      applyTheme(saved.settings.theme)
      await queryClient.invalidateQueries({ queryKey: ['me'] })
      await queryClient.invalidateQueries({ queryKey: ['settings'] })
      toast('Configurações salvas.')
    } catch (reason) {
      setError(errorText(reason))
    }
  }

  async function password(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    try {
      await api('/api/auth/password', { method: 'POST', body: JSON.stringify({ current: data.get('current'), next: data.get('next') }) })
      event.currentTarget.reset()
      toast('Senha alterada.')
    } catch (reason) {
      toast(errorText(reason))
    }
  }

  if (!current) return <p>Carregando…</p>
  return (
    <div className="space-y-6">
      <PageTitle title="Configurações" />
      <Panel>
        <form className="grid gap-4 md:grid-cols-2" onSubmit={save}>
          <Field label="Tema">
            <select className={inputClass} name="theme" defaultValue={current.settings.theme}>
              <option value="system">Sistema</option>
              <option value="light">Claro</option>
              <option value="dark">Escuro</option>
            </select>
          </Field>
          <Field label="Fuso horário">
            <input className={inputClass} name="timezone" list="zones" defaultValue={current.settings.timezone} />
            <datalist id="zones">{zones.map((zone) => <option key={zone} value={zone} />)}</datalist>
          </Field>
          <Field label="Novos cartões por dia"><input className={inputClass} name="dailyNewCardLimit" type="number" min={0} max={500} defaultValue={current.settings.dailyNewCardLimit} /></Field>
          <Field label="Revisões por dia"><input className={inputClass} name="dailyReviewLimit" type="number" min={0} max={2000} defaultValue={current.settings.dailyReviewLimit} /></Field>
          <Field label="Retenção desejada"><input className={inputClass} name="requestRetention" type="number" min={0.7} max={0.99} step={0.01} defaultValue={current.settings.requestRetention} /></Field>
          <Field label="Intervalo máximo, em dias"><input className={inputClass} name="maximumInterval" type="number" min={1} max={36500} defaultValue={current.settings.maximumInterval} /></Field>
          {error ? <p className="text-sm text-danger md:col-span-2">{error}</p> : null}
          <Button>Salvar</Button>
        </form>
      </Panel>
      <Panel>
        <h2 className="font-serif text-2xl">Integrações</h2>
        <p className="mt-2 text-sm">Armazenamento: {current.integrations.storage === 's3' ? 'S3 configurado' : 'disco local da API'}.</p>
        <p className="mt-2 text-sm">{current.integrations.ai.configured ? `IA ativa com o modelo ${current.integrations.ai.model}.` : current.integrations.ai.message}</p>
        <p className="mt-2 text-sm">{current.integrations.transcription.configured ? `Transcrição ativa com ${current.integrations.transcription.model}.` : 'A transcrição usa a mesma chave da IA.'}</p>
        <a className="mt-3 inline-block text-sm text-accent" href={apiUrl('/api/auth/export')}>Baixar exportação JSON</a>
      </Panel>
      <Panel>
        <h2 className="font-serif text-2xl">Senha</h2>
        <form className="mt-3 grid gap-3 md:grid-cols-2" onSubmit={password}>
          <Field label="Senha atual"><input className={inputClass} name="current" type="password" required /></Field>
          <Field label="Nova senha"><input className={inputClass} name="next" type="password" minLength={8} required /></Field>
          <Button variant="soft">Alterar senha</Button>
        </form>
      </Panel>
      <Panel>
        <h2 className="font-serif text-2xl">Atividade recente</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {activity.data?.items.length ? activity.data.items.map((item) => <li key={item.id}>{formatWhen(item.createdAt)} · {item.summary}</li>) : <li className="text-muted">As criações, envios e alterações relevantes aparecem aqui.</li>}
        </ul>
      </Panel>
    </div>
  )
}
