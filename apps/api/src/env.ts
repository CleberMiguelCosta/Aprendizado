import fs from 'fs'
import path from 'path'
import dotenv from 'dotenv'

const envFiles = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '../../.env'),
]

for (const file of envFiles) {
  if (fs.existsSync(file)) {
    dotenv.config({ path: file })
    break
  }
}

function bool(value: string | undefined, fallback: boolean) {
  if (value === undefined || value.trim() === '') return fallback
  return value === 'true' || value === '1'
}

function num(value: string | undefined, fallback: number) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

export const env = {
  databaseUrl: process.env.DATABASE_URL || 'postgresql://postgres:aprendizado@127.0.0.1:5432/aprendizado',
  embeddedPostgres: bool(process.env.EMBEDDED_POSTGRES, true),
  postgresPort: num(process.env.POSTGRES_PORT, 5432),
  postgresDataDir: process.env.POSTGRES_DATA_DIR || 'data/postgres',
  port: num(process.env.PORT, 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  /** Origens extras (vírgula), úteis para preview da Vercel + domínio customizado. */
  clientOrigins: (process.env.CLIENT_ORIGINS || '')
    .split(',')
    .map((item) => item.trim().replace(/\/$/, ''))
    .filter(Boolean),
  sessionDays: num(process.env.SESSION_DAYS, 30),
  trustProxy: bool(process.env.TRUST_PROXY, false),
  /**
   * Cookie cross-site (frontend Vercel + API em outro host).
   * Em produção, se CLIENT_ORIGIN não for localhost, usa None automaticamente
   * (ou force com COOKIE_SAMESITE=none|lax|strict).
   */
  cookieSameSite: (() => {
    const value = (process.env.COOKIE_SAMESITE || '').toLowerCase()
    if (value === 'lax' || value === 'none' || value === 'strict') return value
    return '' as const
  })(),
  allowRegistration: bool(process.env.ALLOW_REGISTRATION, true),
  uploadDir: process.env.UPLOAD_DIR || 'uploads',
  maxUploadMb: num(process.env.MAX_UPLOAD_MB, 20),
  maxAudioMb: num(process.env.MAX_AUDIO_MB, 80),
  s3: {
    bucket: process.env.S3_BUCKET || '',
    region: process.env.S3_REGION || 'auto',
    endpoint: process.env.S3_ENDPOINT || '',
    accessKeyId: process.env.S3_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
    forcePathStyle: bool(process.env.S3_FORCE_PATH_STYLE, false),
  },
  openai: {
    apiKey: process.env.OPENAI_API_KEY || '',
    baseUrl: (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''),
    model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    transcribeModel: process.env.OPENAI_TRANSCRIBE_MODEL || 'whisper-1',
  },
}

export function setDatabaseUrl(url: string) {
  process.env.DATABASE_URL = url
  env.databaseUrl = url
}

export function repoRoot() {
  if (fs.existsSync(path.resolve(process.cwd(), 'apps/api/prisma/schema.prisma'))) return process.cwd()
  if (fs.existsSync(path.resolve(process.cwd(), 'prisma/schema.prisma'))) return path.resolve(process.cwd(), '../..')
  return process.cwd()
}

export function apiRoot() {
  if (fs.existsSync(path.resolve(process.cwd(), 'prisma/schema.prisma'))) return process.cwd()
  return path.join(repoRoot(), 'apps/api')
}

export function absFromRepo(relativePath: string) {
  return path.isAbsolute(relativePath) ? relativePath : path.resolve(repoRoot(), relativePath)
}

export const AI_SETUP_MESSAGE =
  'A inteligência artificial não está configurada. Defina OPENAI_API_KEY no arquivo .env na raiz do projeto e reinicie a API. Opcionalmente ajuste OPENAI_BASE_URL, OPENAI_MODEL e OPENAI_TRANSCRIBE_MODEL. Nenhuma resposta é inventada no lugar do serviço.'
