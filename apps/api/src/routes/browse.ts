import crypto from 'crypto'
import { Prisma } from '@prisma/client'
import { Router } from 'express'
import { z } from 'zod'
import { integrationStatus, sourceText, suggestCards, summarizeMaterial } from '../lib/ai'
import { logActivity } from '../lib/activity'
import { currentUser, requireAuth } from '../lib/auth'
import { HttpError } from '../lib/errors'
import { parseBody, timezoneSchema, wrap } from '../lib/http'
import { dashboard } from '../lib/insights'
import { presentCard } from '../lib/review'
import { presentCategory, presentFileSummary, presentNoteSummary, presentSettings } from '../lib/present'
import { db } from '../lib/prisma'
import { globalSearch, statistics } from '../lib/search'
import { addStudyTime } from '../lib/insights'

const optionalText = z.union([z.string(), z.literal('')]).optional().transform((value) => value || undefined)
const optionalType = z
  .union([z.enum(['note', 'file', 'card', 'category', 'tag', 'transcript']), z.literal('')])
  .optional()
  .transform((value) => value || undefined)

const router = Router()
router.use(requireAuth)

router.get(
  '/dashboard',
  wrap(async (req, res) => {
    const { user, settings } = currentUser(req)
    res.json(await dashboard(user.id, settings))
  }),
)

router.get(
  '/stats',
  wrap(async (req, res) => {
    const { user, settings } = currentUser(req)
    const days = Number(req.query.days || 30)
    res.json(await statistics(user.id, settings.timezone, [7, 30, 90, 365].includes(days) ? days : 30))
  }),
)

router.get(
  '/search',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const query = parseBody(
      z.object({
        q: z.string().trim().min(1, 'Digite algo para buscar.').max(120),
        type: optionalType,
        categoryId: optionalText,
        from: optionalText,
        to: optionalText,
      }),
      req.query,
    )
    res.json(await globalSearch(user.id, query))
  }),
)

router.post(
  '/study/ping',
  wrap(async (req, res) => {
    const { user, settings } = currentUser(req)
    const body = parseBody(z.object({ seconds: z.number().int().min(0).max(120) }), req.body)
    res.json(await addStudyTime(user.id, body.seconds, settings.timezone))
  }),
)

router.post(
  '/access',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const body = parseBody(z.object({ type: z.enum(['note', 'file', 'card', 'category']), id: z.string() }), req.body)
    const data = { lastAccessedAt: new Date() }
    const where = { id: body.id, userId: user.id }
    const result =
      body.type === 'note'
        ? await db().note.updateMany({ where, data })
        : body.type === 'file'
          ? await db().studyFile.updateMany({ where, data })
          : body.type === 'card'
            ? await db().card.updateMany({ where, data })
            : await db().category.updateMany({ where, data })
    if (result.count !== 1) throw new HttpError(404, 'Conteúdo não encontrado.')
    res.json({ ok: true })
  }),
)

router.get(
  '/pins',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const [categories, notes, files, cards, snippets, markers] = await Promise.all([
      db().category.findMany({ where: { userId: user.id, pinned: true }, include: { _count: { select: { notes: true, files: true, cards: true } } } }),
      db().note.findMany({ where: { userId: user.id, pinned: true }, include: { tags: { include: { tag: true } }, categories: { include: { category: true } } } }),
      db().studyFile.findMany({ where: { userId: user.id, pinned: true }, include: { tags: { include: { tag: true } }, categories: { include: { category: true } } } }),
      db().card.findMany({ where: { userId: user.id, pinned: true }, include: { tags: { include: { tag: true } }, categories: { include: { category: true } } } }),
      db().snippetPin.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' } }),
      db().audioMarker.findMany({ where: { userId: user.id, pinned: true }, include: { file: { select: { id: true, originalName: true } } } }),
    ])
    res.json({
      categories: categories.map(presentCategory),
      notes: notes.map(presentNoteSummary),
      files: files.map(presentFileSummary),
      cards: cards.map(presentCard),
      snippets,
      markers: markers.map((marker) => ({
        id: marker.id,
        fileId: marker.fileId,
        fileName: marker.file.originalName,
        timeSec: marker.timeSec,
        label: marker.label,
        note: marker.note,
      })),
    })
  }),
)

router.post(
  '/pins',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const body = parseBody(
      z.object({
        kind: z.enum(['text', 'audio']),
        targetId: z.string(),
        title: z.string().max(120).optional(),
        excerpt: z.string().trim().min(1).max(500),
        meta: z.record(z.unknown()).optional(),
      }),
      req.body,
    )
    if (body.kind === 'text') {
      const note = await db().note.findFirst({ where: { id: body.targetId, userId: user.id } })
      if (!note) throw new HttpError(404, 'Nota não encontrada.')
    } else {
      const file = await db().studyFile.findFirst({ where: { id: body.targetId, userId: user.id } })
      if (!file) throw new HttpError(404, 'Arquivo não encontrado.')
    }
    const dedupeKey = crypto.createHash('sha256').update(`${body.excerpt}:${JSON.stringify(body.meta ?? {})}`).digest('hex').slice(0, 32)
    const pin = await db().snippetPin.upsert({
      where: { userId_kind_targetId_dedupeKey: { userId: user.id, kind: body.kind, targetId: body.targetId, dedupeKey } },
      create: { userId: user.id, kind: body.kind, targetId: body.targetId, dedupeKey, title: body.title ?? '', excerpt: body.excerpt, meta: body.meta as Prisma.InputJsonValue | undefined },
      update: { title: body.title ?? '', excerpt: body.excerpt },
    })
    res.status(201).json(pin)
  }),
)

router.delete(
  '/pins/:id',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const pin = await db().snippetPin.findFirst({ where: { id: req.params.id, userId: user.id } })
    if (!pin) throw new HttpError(404, 'Trecho fixado não encontrado.')
    await db().snippetPin.delete({ where: { id: pin.id } })
    res.status(204).end()
  }),
)

router.get(
  '/settings',
  wrap(async (req, res) => {
    const { settings } = currentUser(req)
    res.json({ settings: presentSettings(settings), integrations: integrationStatus() })
  }),
)

router.patch(
  '/settings',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const body = parseBody(
      z.object({
        theme: z.enum(['system', 'light', 'dark']).optional(),
        dailyNewCardLimit: z.number().int().min(0).max(500).optional(),
        dailyReviewLimit: z.number().int().min(0).max(2000).optional(),
        requestRetention: z.number().min(0.7).max(0.99).optional(),
        maximumInterval: z.number().int().min(1).max(36500).optional(),
        timezone: timezoneSchema.optional(),
      }),
      req.body,
    )
    const settings = await db().userSettings.update({ where: { userId: user.id }, data: body })
    await logActivity(user.id, 'update', 'settings', settings.id, 'Configurações atualizadas')
    res.json({ settings: presentSettings(settings), integrations: integrationStatus() })
  }),
)

router.get(
  '/activity',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const items = await db().activityLog.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 40 })
    res.json({ items })
  }),
)

router.get(
  '/tags',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const items = await db().tag.findMany({ where: { userId: user.id }, orderBy: { name: 'asc' } })
    res.json({ items: items.map((tag) => ({ id: tag.id, name: tag.name })) })
  }),
)

router.post(
  '/ai/cards',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const body = parseBody(
      z.object({
        sourceType: z.enum(['note', 'file', 'text']).optional(),
        sourceId: z.string().optional(),
        text: z.string().max(24000).optional(),
      }),
      req.body,
    )
    const material = await sourceText(user.id, body.sourceType, body.sourceId, body.text)
    res.json(await suggestCards(material))
  }),
)

router.post(
  '/ai/summarize',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const body = parseBody(
      z.object({
        sourceType: z.enum(['note', 'file', 'text']).optional(),
        sourceId: z.string().optional(),
        text: z.string().max(24000).optional(),
      }),
      req.body,
    )
    const material = await sourceText(user.id, body.sourceType, body.sourceId, body.text)
    res.json(await summarizeMaterial(material))
  }),
)

export default router
