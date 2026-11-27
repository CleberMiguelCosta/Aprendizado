import { env } from '../env'

function normalizeOrigin(value: string) {
  return value.trim().replace(/\/$/, '')
}

export function allowedOrigins() {
  const list = [normalizeOrigin(env.clientOrigin), ...env.clientOrigins.map(normalizeOrigin)]
  return [...new Set(list.filter(Boolean))]
}

export function isAllowedOrigin(origin: string | undefined) {
  if (!origin) return false
  return allowedOrigins().includes(normalizeOrigin(origin))
}

export function corsOrigin(origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) {
  if (!origin) {
    callback(null, true)
    return
  }
  if (isAllowedOrigin(origin)) {
    callback(null, true)
    return
  }
  callback(null, false)
}
