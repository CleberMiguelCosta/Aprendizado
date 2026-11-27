const raw = (import.meta.env.VITE_API_URL as string | undefined)?.trim() || ''

/** URL absoluta da API em produção (ex.: https://api.exemplo.com). Vazio = mesmo domínio / proxy local. */
export const API_BASE = raw.replace(/\/$/, '')

export function apiUrl(path: string) {
  if (!path.startsWith('/')) return `${API_BASE}/${path}`
  return `${API_BASE}${path}`
}

export function isRemoteApi() {
  return Boolean(API_BASE)
}
