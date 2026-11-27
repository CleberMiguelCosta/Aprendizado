import { useEffect, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Brain,
  ChartColumn,
  FolderOpen,
  Headphones,
  Home,
  Layers,
  LogOut,
  Menu,
  NotebookPen,
  Pin,
  Plus,
  Search,
  Settings,
  X,
} from 'lucide-react'
import { api } from '../lib/api'
import { applyTheme } from '../lib/theme'
import type { Category, Me } from '../lib/types'

const links = [
  { to: '/', label: 'Início', icon: Home, end: true },
  { to: '/revisar', label: 'Revisar', icon: Brain },
  { to: '/notas', label: 'Notas', icon: NotebookPen },
  { to: '/arquivos', label: 'Arquivos', icon: FolderOpen },
  { to: '/audio', label: 'Áudio', icon: Headphones },
  { to: '/cartoes', label: 'Cartões', icon: Layers },
  { to: '/fixados', label: 'Fixados', icon: Pin },
  { to: '/busca', label: 'Busca', icon: Search },
  { to: '/estatisticas', label: 'Estatísticas', icon: ChartColumn },
  { to: '/configuracoes', label: 'Configurações', icon: Settings },
]

export function Shell() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const me = useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/api/auth/me') })
  const categories = useQuery({ queryKey: ['categories'], queryFn: () => api<{ tree: Category[] }>('/api/categories') })
  const review = useQuery({ queryKey: ['review-next'], queryFn: () => api<{ counts: { pending: number } }>('/api/review/next') })

  useEffect(() => {
    if (me.data) applyTheme(me.data.settings.theme)
  }, [me.data])

  useEffect(() => {
    let last = Date.now()
    let visible = document.visibilityState === 'visible'
    const flush = () => {
      const now = Date.now()
      if (!visible) {
        last = now
        return
      }
      const seconds = Math.min(120, Math.round((now - last) / 1000))
      if (seconds >= 15) {
        last = now
        void api('/api/study/ping', { method: 'POST', body: JSON.stringify({ seconds }), keepalive: true }).catch(() => undefined)
      }
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush()
      visible = document.visibilityState === 'visible'
      last = Date.now()
    }
    const timer = window.setInterval(flush, 30_000)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  async function logout() {
    await api('/api/auth/logout', { method: 'POST' })
    queryClient.clear()
    navigate('/entrar')
  }

  const nav = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-4 py-5">
        <div>
          <p className="font-serif text-2xl">Aprendizado</p>
          <p className="text-sm text-muted">notas, arquivos e memória</p>
        </div>
        <button className="md:hidden" onClick={() => setOpen(false)} aria-label="Fechar menu"><X /></button>
      </div>
      <nav className="space-y-1 px-3" aria-label="Principal">
        {links.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            end={link.end}
            onClick={() => setOpen(false)}
            className={({ isActive }) => `flex items-center gap-3 rounded-2xl px-3 py-2 text-sm ${isActive ? 'bg-accentSoft text-accent' : 'hover:bg-black/5 dark:hover:bg-white/10'}`}
          >
            <link.icon size={18} />
            <span className="flex-1">{link.label}</span>
            {link.to === '/revisar' && review.data?.counts.pending ? (
              <span className="rounded-full bg-accentStrong px-2 py-0.5 text-xs text-white">{review.data.counts.pending}</span>
            ) : null}
          </NavLink>
        ))}
      </nav>
      <div className="mt-6 flex items-center justify-between px-4">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">Categorias</h2>
        <button aria-label="Nova categoria" onClick={() => navigate('/categorias?nova=1')}><Plus size={16} /></button>
      </div>
      <div className="mt-2 flex-1 overflow-auto px-3 pb-4">
        <CategoryTree nodes={categories.data?.tree || []} onNavigate={() => setOpen(false)} />
      </div>
      <div className="border-t border-line p-4">
        <p className="truncate text-sm font-semibold">{me.data?.user.name}</p>
        <button className="mt-2 flex items-center gap-2 text-sm text-muted" onClick={logout}><LogOut size={16} /> Sair</button>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen md:grid md:grid-cols-[260px_1fr]">
      <a className="skip-link" href="#conteudo">Pular para o conteúdo</a>
      <aside className="hidden border-r border-line bg-elevated md:block">{nav}</aside>
      {open ? <div className="fixed inset-0 z-30 bg-black/40 md:hidden" onClick={() => setOpen(false)}><aside className="h-full w-72 bg-elevated" onClick={(event) => event.stopPropagation()}>{nav}</aside></div> : null}
      <div className="min-w-0">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-line bg-bg/90 px-4 py-3 backdrop-blur">
          <button className="md:hidden" onClick={() => setOpen(true)} aria-label="Abrir menu"><Menu /></button>
          <form
            className="flex-1"
            onSubmit={(event) => {
              event.preventDefault()
              navigate(`/busca?q=${encodeURIComponent(query)}`)
            }}
          >
            <label className="sr-only" htmlFor="busca-global">Busca global</label>
            <input
              id="busca-global"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar notas, arquivos, cartões e tags"
              className="w-full rounded-full border border-line bg-elevated px-4 py-2 outline-none focus:border-accent"
            />
          </form>
        </header>
        <main id="conteudo" className="mx-auto w-full max-w-6xl px-4 py-6 md:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

function CategoryTree({ nodes, onNavigate }: { nodes: Category[]; onNavigate: () => void }) {
  if (!nodes.length) return <p className="px-3 text-sm text-muted">Nenhuma categoria ainda.</p>
  return (
    <ul className="space-y-1">
      {nodes.map((node) => (
        <li key={node.id}>
          <NavLink to={`/categorias/${node.id}`} onClick={onNavigate} className={({ isActive }) => `flex items-center gap-2 rounded-xl px-3 py-1.5 text-sm ${isActive ? 'bg-accentSoft' : 'hover:bg-black/5 dark:hover:bg-white/10'}`}>
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: node.color }} />
            <span className="truncate">{node.name}</span>
          </NavLink>
          {node.children?.length ? <div className="ml-4"><CategoryTree nodes={node.children} onNavigate={onNavigate} /></div> : null}
        </li>
      ))}
    </ul>
  )
}

export function PageTitle({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <h1 className="font-serif text-4xl">{title}</h1>
      {action}
    </div>
  )
}

export function useMe() {
  return useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/api/auth/me') })
}
