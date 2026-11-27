import path from 'path'
import express from 'express'
import cookieParser from 'cookie-parser'
import cors from 'cors'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import fs from 'fs'
import { env } from './env'
import { corsOrigin } from './lib/cors'
import { errorHandler } from './middleware/error'
import auth from './routes/auth'
import browse from './routes/browse'
import cards from './routes/cards'
import categories from './routes/categories'
import files from './routes/files'
import notes from './routes/notes'
import review from './routes/review'

export function createApp() {
  const app = express()
  app.set('trust proxy', env.trustProxy ? 1 : false)
  app.disable('x-powered-by')
  app.use(
    helmet({
      // Permite o frontend na Vercel embutir áudio/PDF/imagens vindos da API.
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      crossOriginEmbedderPolicy: false,
      contentSecurityPolicy:
        env.nodeEnv === 'production'
          ? {
              directives: {
                defaultSrc: ["'self'"],
                imgSrc: ["'self'", 'data:', 'blob:'],
                mediaSrc: ["'self'", 'blob:'],
                styleSrc: ["'self'", "'unsafe-inline'"],
                scriptSrc: ["'self'"],
                connectSrc: ["'self'"],
                frameSrc: ["'self'"],
                objectSrc: ["'none'"],
                baseUri: ["'self'"],
              },
            }
          : false,
    }),
  )
  app.use(cors({ origin: corsOrigin, credentials: true }))
  app.use(cookieParser())
  app.use(express.json({ limit: '2mb' }))
  app.use(
    rateLimit({
      windowMs: 60_000,
      limit: 600,
      standardHeaders: true,
      legacyHeaders: false,
      message: { message: 'Muitas requisições. Aguarde um instante.' },
    }),
  )
  app.use((req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next()
    if (req.get('x-requested-with') !== 'aprendizado') {
      res.status(403).json({ message: 'Requisição recusada.' })
      return
    }
    next()
  })
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, storage: Boolean(env.s3.bucket && env.s3.accessKeyId) ? 's3' : 'local', ai: Boolean(env.openai.apiKey) })
  })
  const authLimit = rateLimit({
    windowMs: 15 * 60_000,
    limit: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Muitas tentativas. Aguarde alguns minutos.' },
  })
  app.use('/api/auth/login', authLimit)
  app.use('/api/auth/register', authLimit)
  app.use('/api/auth', auth)
  app.use('/api/categories', categories)
  app.use('/api/notes', notes)
  app.use('/api/files', files)
  app.use('/api/cards', cards)
  app.use('/api/review', review)
  app.use('/api', browse)
  app.use('/api', (_req, res) => {
    res.status(404).json({ message: 'Recurso não encontrado.' })
  })
  const webDist = path.resolve(__dirname, '../../web/dist')
  if (env.nodeEnv === 'production' && fs.existsSync(webDist)) {
    app.use(express.static(webDist))
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next()
      res.sendFile(path.join(webDist, 'index.html'))
    })
  }
  app.use(errorHandler)
  return app
}
