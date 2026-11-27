import { Navigate, Route, Routes } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ApiError, api } from './lib/api'
import type { Me } from './lib/types'
import { Shell } from './components/Shell'
import { Spinner, ToastProvider } from './components/ui'
import { Login, Register } from './pages/Auth'
import { Dashboard } from './pages/Dashboard'
import { Review } from './pages/Review'
import { Notes, NotePage } from './pages/Notes'
import { Files, FilePage } from './pages/Files'
import { Cards, CardPage } from './pages/Cards'
import { Categories } from './pages/Categories'
import { SearchPage } from './pages/Search'
import { Stats } from './pages/Stats'
import { Pinned } from './pages/Pinned'
import { Settings } from './pages/Settings'

function Gate() {
  const me = useQuery({
    queryKey: ['me'],
    retry: false,
    queryFn: async () => {
      try {
        return await api<Me>('/api/auth/me')
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null
        throw error
      }
    },
  })
  if (me.isLoading) {
    return <div className="grid min-h-screen place-items-center"><Spinner /></div>
  }
  if (me.isError) {
    return <div className="grid min-h-screen place-items-center px-6 text-center">Não foi possível falar com a API. Confira se o servidor está em execução.</div>
  }
  if (!me.data) return <Navigate to="/entrar" replace />
  return <Shell />
}

export default function App() {
  return (
    <ToastProvider>
      <Routes>
        <Route path="/entrar" element={<Login />} />
        <Route path="/registrar" element={<Register />} />
        <Route element={<Gate />}>
          <Route index element={<Dashboard />} />
          <Route path="revisar" element={<Review />} />
          <Route path="notas" element={<Notes />} />
          <Route path="notas/:id" element={<NotePage />} />
          <Route path="arquivos" element={<Files />} />
          <Route path="arquivos/:id" element={<FilePage />} />
          <Route path="audio" element={<Files audio />} />
          <Route path="cartoes" element={<Cards />} />
          <Route path="cartoes/novo" element={<CardPage />} />
          <Route path="cartoes/:id" element={<CardPage />} />
          <Route path="categorias" element={<Categories />} />
          <Route path="categorias/:id" element={<Categories />} />
          <Route path="fixados" element={<Pinned />} />
          <Route path="busca" element={<SearchPage />} />
          <Route path="estatisticas" element={<Stats />} />
          <Route path="configuracoes" element={<Settings />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ToastProvider>
  )
}
