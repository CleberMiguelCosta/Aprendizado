import { FormEvent, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { api, errorText } from '../lib/api'
import { Button, Field, inputClass } from '../components/ui'

function AuthCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center px-4">
      <div className="w-full max-w-md rounded-3xl border border-line bg-elevated p-8 shadow-card">
        <p className="text-sm text-muted">Aprendizado</p>
        <h1 className="mt-1 font-serif text-4xl">{title}</h1>
        {children}
      </div>
    </div>
  )
}

export function Login() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setPending(true)
    setError('')
    try {
      await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: data.get('email'), password: data.get('password') }),
      })
      await queryClient.invalidateQueries({ queryKey: ['me'] })
      navigate('/')
    } catch (reason) {
      setError(errorText(reason))
    } finally {
      setPending(false)
    }
  }

  return (
    <AuthCard title="Entrar">
      <form className="mt-6 space-y-4" onSubmit={submit}>
        <Field label="E-mail"><input className={inputClass} name="email" type="email" autoComplete="username" required /></Field>
        <Field label="Senha"><input className={inputClass} name="password" type="password" autoComplete="current-password" required /></Field>
        {error ? <p className="text-sm text-danger" role="alert">{error}</p> : null}
        <Button className="w-full" disabled={pending}>{pending ? 'Entrando…' : 'Entrar'}</Button>
      </form>
      <p className="mt-4 text-sm text-muted">Ainda não tem conta? <Link className="text-accent" to="/registrar">Criar conta</Link></p>
    </AuthCard>
  )
}

export function Register() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setPending(true)
    setError('')
    try {
      await api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name: data.get('name'), email: data.get('email'), password: data.get('password') }),
      })
      await queryClient.invalidateQueries({ queryKey: ['me'] })
      navigate('/')
    } catch (reason) {
      setError(errorText(reason))
    } finally {
      setPending(false)
    }
  }

  return (
    <AuthCard title="Criar conta">
      <form className="mt-6 space-y-4" onSubmit={submit}>
        <Field label="Nome"><input className={inputClass} name="name" required minLength={2} /></Field>
        <Field label="E-mail"><input className={inputClass} name="email" type="email" autoComplete="username" required /></Field>
        <Field label="Senha"><input className={inputClass} name="password" type="password" autoComplete="new-password" required minLength={8} /></Field>
        {error ? <p className="text-sm text-danger" role="alert">{error}</p> : null}
        <Button className="w-full" disabled={pending}>{pending ? 'Criando…' : 'Criar conta'}</Button>
      </form>
      <p className="mt-4 text-sm text-muted">Já estuda por aqui? <Link className="text-accent" to="/entrar">Entrar</Link></p>
    </AuthCard>
  )
}
