import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { env } from '../env'
import { logActivity } from '../lib/activity'
import { clearSessionCookie, createSession, currentUser, requireAuth, setSessionCookie } from '../lib/auth'
import { HttpError } from '../lib/errors'
import { parseBody, wrap } from '../lib/http'
import { presentSettings, presentUser } from '../lib/present'
import { db } from '../lib/prisma'
import { storage } from '../lib/storage'

const router = Router()
const dummyHash = bcrypt.hash('placeholder-password', 12)

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Informe seu nome.').max(80),
  email: z.string().trim().email('Informe um e-mail válido.').max(180),
  password: z.string().min(8, 'A senha precisa ter pelo menos 8 caracteres.').max(200),
})

router.post(
  '/register',
  wrap(async (req, res) => {
    if (!env.allowRegistration) throw new HttpError(403, 'O cadastro de novas contas está fechado.')
    const body = parseBody(registerSchema, req.body)
    const email = body.email.toLowerCase()
    try {
      const user = await db().user.create({
        data: {
          email,
          name: body.name,
          passwordHash: await bcrypt.hash(body.password, 12),
          settings: { create: {} },
        },
      })
      const token = await createSession(user.id, req.get('user-agent') || '')
      setSessionCookie(res, token)
      await logActivity(user.id, 'register', 'user', user.id, 'Conta criada')
      res.status(201).json({ user: presentUser(user) })
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new HttpError(409, 'Já existe uma conta com este e-mail.')
      }
      throw error
    }
  }),
)

router.post(
  '/login',
  wrap(async (req, res) => {
    const body = parseBody(registerSchema.pick({ email: true, password: true }), req.body)
    const user = await db().user.findUnique({ where: { email: body.email.toLowerCase() }, include: { settings: true } })
    const matches = user ? await bcrypt.compare(body.password, user.passwordHash) : false
    if (!user || !matches) {
      await bcrypt.compare(body.password, await dummyHash)
      throw new HttpError(401, 'E-mail ou senha incorretos.')
    }
    await db().session.deleteMany({ where: { expiresAt: { lt: new Date() } } })
    const token = await createSession(user.id, req.get('user-agent') || '')
    const extra = await db().session.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, skip: 8 })
    if (extra.length) await db().session.deleteMany({ where: { id: { in: extra.map((item) => item.id) } } })
    setSessionCookie(res, token)
    res.json({ user: presentUser(user), settings: user.settings ? presentSettings(user.settings) : null })
  }),
)

router.post(
  '/logout',
  wrap(async (req, res) => {
    const token = req.cookies?.sid
    if (typeof token === 'string') {
      const crypto = await import('crypto')
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex')
      await db().session.deleteMany({ where: { tokenHash } })
    }
    clearSessionCookie(res)
    res.status(204).end()
  }),
)

router.get(
  '/me',
  requireAuth,
  wrap(async (req, res) => {
    const { user, settings } = currentUser(req)
    res.json({ user, settings: presentSettings(settings) })
  }),
)

router.patch(
  '/me',
  requireAuth,
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const body = parseBody(z.object({ name: z.string().trim().min(2).max(80) }), req.body)
    const updated = await db().user.update({ where: { id: user.id }, data: { name: body.name } })
    res.json({ user: presentUser(updated) })
  }),
)

router.post(
  '/password',
  requireAuth,
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const body = parseBody(
      z.object({
        current: z.string().min(1),
        next: z.string().min(8, 'A nova senha precisa ter pelo menos 8 caracteres.').max(200),
      }),
      req.body,
    )
    const stored = await db().user.findUniqueOrThrow({ where: { id: user.id } })
    if (!(await bcrypt.compare(body.current, stored.passwordHash))) throw new HttpError(400, 'A senha atual não confere.')
    await db().user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(body.next, 12) } })
    res.json({ ok: true })
  }),
)

router.delete(
  '/account',
  requireAuth,
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const body = parseBody(z.object({ password: z.string().min(1) }), req.body)
    const stored = await db().user.findUniqueOrThrow({ where: { id: user.id } })
    if (!(await bcrypt.compare(body.password, stored.passwordHash))) throw new HttpError(400, 'A senha não confere.')
    const files = await db().studyFile.findMany({ where: { userId: user.id }, select: { storageKey: true } })
    await db().category.updateMany({ where: { userId: user.id }, data: { parentId: null } })
    await db().user.delete({ where: { id: user.id } })
    await Promise.all(files.map((file) => storage().delete(file.storageKey).catch(() => undefined)))
    clearSessionCookie(res)
    res.status(204).end()
  }),
)

router.get(
  '/export',
  requireAuth,
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const userId = user.id
    const [profile, settings, categories, tags, notes, files, cards, reviews, markers, snippets, studyTimes] = await Promise.all([
      db().user.findUnique({ where: { id: userId }, select: { id: true, email: true, name: true, createdAt: true } }),
      db().userSettings.findUnique({ where: { userId } }),
      db().category.findMany({ where: { userId } }),
      db().tag.findMany({ where: { userId } }),
      db().note.findMany({ where: { userId }, include: { categories: true, tags: true, comments: true, outgoing: true } }),
      db().studyFile.findMany({ where: { userId }, include: { categories: true, tags: true, transcript: true, markers: true, progress: true } }),
      db().card.findMany({ where: { userId }, include: { categories: true, tags: true } }),
      db().reviewLog.findMany({ where: { userId } }),
      db().audioMarker.findMany({ where: { userId } }),
      db().snippetPin.findMany({ where: { userId } }),
      db().studyTime.findMany({ where: { userId } }),
    ])
    res.setHeader('Content-Disposition', 'attachment; filename="aprendizado.json"')
    res.json({
      exportedAt: new Date().toISOString(),
      note: 'Este arquivo contém os seus dados, sem a senha e sem os binários. O backup completo, com arquivos, é o comando npm run backup.',
      profile,
      settings,
      categories,
      tags,
      notes,
      files,
      cards,
      reviews,
      markers,
      snippets,
      studyTimes,
    })
  }),
)

export default router
