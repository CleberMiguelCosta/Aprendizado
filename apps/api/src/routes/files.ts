import crypto from 'crypto'
import { Readable } from 'stream'
import { Router } from 'express'
import multer from 'multer'
import { z } from 'zod'
import { env } from '../env'
import { beginTranscription } from '../lib/ai'
import { logActivity } from '../lib/activity'
import { currentUser, requireAuth } from '../lib/auth'
import { extractDocument } from '../lib/extract'
import { HttpError } from '../lib/errors'
import { idList, parseBody, tagList, wrap } from '../lib/http'
import { assertCategories, syncTags } from '../lib/ownership'
import { presentFileSummary, sendFile } from '../lib/present'
import { db } from '../lib/prisma'
import { storage } from '../lib/storage'
import { buildSearch, fold } from '../lib/text'
import { acceptUpload, safeOriginalName } from '../lib/uploads'

const router = Router()
router.use(requireAuth)

const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: Math.max(env.maxUploadMb, env.maxAudioMb) * 1024 * 1024, files: 1 },
})

const fileInclude = {
  tags: { include: { tag: true } },
  categories: { include: { category: true } },
  transcript: true,
  markers: { orderBy: { timeSec: 'asc' as const } },
  progress: true,
}

function detail(file: {
  id: string
  originalName: string
  mimeType: string
  size: number
  kind: string
  description: string
  annotation: string
  contentText: string
  pinned: boolean
  createdAt: Date
  updatedAt: Date
  lastAccessedAt: Date
  tags: Array<{ tag: { name: string } }>
  categories: Array<{ category: { id: string; name: string; color: string } }>
  transcript: { status: string; text: string; error: string; provider: string; updatedAt: Date } | null
  markers: Array<{ id: string; timeSec: number; label: string; note: string; pinned: boolean; createdAt: Date }>
  progress: { positionSec: number; durationSec: number; updatedAt: Date } | null
}) {
  return {
    ...presentFileSummary({ ...file, tags: file.tags, categories: file.categories } as never),
    annotation: file.annotation,
    contentText: file.contentText,
    transcript: file.transcript
      ? {
          status: file.transcript.status,
          text: file.transcript.text,
          error: file.transcript.error,
          provider: file.transcript.provider,
          updatedAt: file.transcript.updatedAt.toISOString(),
        }
      : null,
    markers: file.markers.map((marker) => ({ ...marker, createdAt: marker.createdAt.toISOString() })),
    progress: file.progress
      ? { positionSec: file.progress.positionSec, durationSec: file.progress.durationSec, updatedAt: file.progress.updatedAt.toISOString() }
      : null,
  }
}

function byteRange(header?: string) {
  if (!header) return undefined
  const match = /^bytes=(\d+)-(\d*)$/.exec(header)
  if (!match) throw new HttpError(416, 'Intervalo de bytes inválido.')
  return { start: Number(match[1]), end: match[2] ? Number(match[2]) : undefined }
}

router.get(
  '/',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const kind = req.query.kind === 'image' ? 'image' : 'library'
    const audio = req.query.audio === '1'
    const q = typeof req.query.q === 'string' ? req.query.q : ''
    const items = await db().studyFile.findMany({
      where: {
        userId: user.id,
        kind,
        ...(audio ? { mimeType: { startsWith: 'audio/' } } : {}),
        ...(q ? { searchText: { contains: fold(q) } } : {}),
        ...(typeof req.query.categoryId === 'string' ? { categories: { some: { categoryId: req.query.categoryId } } } : {}),
      },
      include: { tags: { include: { tag: true } }, categories: { include: { category: true } } },
      orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }],
      take: 80,
    })
    res.json({ items: items.map(presentFileSummary) })
  }),
)

router.post(
  '/',
  parser.single('file'),
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    if (!req.file) throw new HttpError(400, 'Escolha um arquivo.')
    const kind = req.body?.kind === 'image' ? 'image' : 'library'
    const accepted = acceptUpload(req.file.originalname, req.file.mimetype || 'application/octet-stream', req.file.buffer, kind)
    const name = safeOriginalName(req.file.originalname)
    const extracted = accepted.kind === 'library' ? await extractDocument(name, accepted.mime, req.file.buffer) : { text: '', html: '' }
    const categoryIds = await assertCategories(user.id, parseMaybeList(req.body?.categoryIds))
    const tags = await syncTags(user.id, parseMaybeList(req.body?.tags))
    const description = String(req.body?.description || '').slice(0, 1000)
    const key = `${user.id}/${crypto.randomUUID()}${accepted.ext}`
    await storage().put(key, req.file.buffer, accepted.mime)
    try {
      const file = await db().studyFile.create({
        data: {
          userId: user.id,
          originalName: name,
          mimeType: accepted.mime,
          size: req.file.buffer.length,
          storageKey: key,
          kind: accepted.kind,
          description,
          contentText: extracted.text,
          searchText: buildSearch(name, description, extracted.text, ...tags.map((tag) => tag.name)),
          categories: { create: categoryIds.map((categoryId) => ({ categoryId })) },
          tags: { create: tags.map((tag) => ({ tagId: tag.id })) },
        },
        include: fileInclude,
      })
      await logActivity(user.id, 'upload', 'file', file.id, `Arquivo enviado: ${file.originalName}`)
      res.status(201).json(detail(file))
    } catch (error) {
      await storage().delete(key).catch(() => undefined)
      throw error
    }
  }),
)

router.get(
  '/:id',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const file = await db().studyFile.findFirst({ where: { id: req.params.id, userId: user.id }, include: fileInclude })
    if (!file) throw new HttpError(404, 'Arquivo não encontrado.')
    res.json(detail(file))
  }),
)

router.patch(
  '/:id',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const body = parseBody(
      z.object({
        description: z.string().max(1000).optional(),
        annotation: z.string().max(8000).optional(),
        pinned: z.boolean().optional(),
        categoryIds: idList.optional(),
        tags: tagList.optional(),
      }),
      req.body,
    )
    const current = await db().studyFile.findFirst({ where: { id: req.params.id, userId: user.id }, include: { transcript: true, tags: { include: { tag: true } } } })
    if (!current) throw new HttpError(404, 'Arquivo não encontrado.')
    const categoryIds = body.categoryIds ? await assertCategories(user.id, body.categoryIds) : undefined
    const tags = body.tags ? await syncTags(user.id, body.tags) : undefined
    const description = body.description ?? current.description
    const annotation = body.annotation ?? current.annotation
    const tagNames = tags ? tags.map((tag) => tag.name) : current.tags.map((item) => item.tag.name)
    const file = await db().studyFile.update({
      where: { id: current.id },
      data: {
        description,
        annotation,
        pinned: body.pinned ?? current.pinned,
        searchText: buildSearch(current.originalName, description, annotation, current.contentText, current.transcript?.text, ...tagNames),
      },
      include: fileInclude,
    })
    if (categoryIds) {
      await db().fileCategory.deleteMany({ where: { fileId: file.id } })
      if (categoryIds.length) await db().fileCategory.createMany({ data: categoryIds.map((categoryId) => ({ fileId: file.id, categoryId })) })
    }
    if (tags) {
      await db().fileTag.deleteMany({ where: { fileId: file.id } })
      if (tags.length) await db().fileTag.createMany({ data: tags.map((tag) => ({ fileId: file.id, tagId: tag.id })) })
    }
    const fresh = await db().studyFile.findFirstOrThrow({ where: { id: file.id }, include: fileInclude })
    res.json(detail(fresh))
  }),
)

router.delete(
  '/:id',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const file = await db().studyFile.findFirst({ where: { id: req.params.id, userId: user.id } })
    if (!file) throw new HttpError(404, 'Arquivo não encontrado.')
    await db().studyFile.delete({ where: { id: file.id } })
    await storage().delete(file.storageKey).catch(() => undefined)
    await logActivity(user.id, 'delete', 'file', file.id, `Arquivo removido: ${file.originalName}`)
    res.status(204).end()
  }),
)

router.get(
  '/:id/content',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const file = await db().studyFile.findFirst({ where: { id: req.params.id, userId: user.id } })
    if (!file) throw new HttpError(404, 'Arquivo não encontrado.')
    const opened = await storage().open(file.storageKey, byteRange(req.headers.range))
    sendFile(res, req, file, opened, req.query.download === '1')
  }),
)

router.get(
  '/:id/preview',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const file = await db().studyFile.findFirst({ where: { id: req.params.id, userId: user.id }, include: { transcript: true } })
    if (!file) throw new HttpError(404, 'Arquivo não encontrado.')
    if (file.mimeType.startsWith('audio/')) return res.json({ kind: 'audio', text: file.transcript?.text || '', html: '' })
    if (file.mimeType === 'application/pdf') return res.json({ kind: 'pdf', text: file.contentText, html: '' })
    if (file.originalName.toLowerCase().endsWith('.docx')) {
      const opened = await storage().open(file.storageKey)
      const chunks: Buffer[] = []
      for await (const chunk of opened.stream as Readable) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
      const extracted = await extractDocument(file.originalName, file.mimeType, Buffer.concat(chunks))
      return res.json({ kind: 'html', text: file.contentText, html: extracted.html })
    }
    res.json({ kind: 'text', text: file.contentText, html: '' })
  }),
)

router.post(
  '/:id/transcribe',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    res.json(await beginTranscription(user.id, req.params.id))
  }),
)

router.post(
  '/:id/progress',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const body = parseBody(z.object({ positionSec: z.number().min(0), durationSec: z.number().min(0) }), req.body)
    const file = await db().studyFile.findFirst({ where: { id: req.params.id, userId: user.id } })
    if (!file) throw new HttpError(404, 'Arquivo não encontrado.')
    const progress = await db().audioProgress.upsert({
      where: { fileId: file.id },
      create: { fileId: file.id, positionSec: body.positionSec, durationSec: body.durationSec },
      update: { positionSec: body.positionSec, durationSec: body.durationSec },
    })
    res.json({ positionSec: progress.positionSec, durationSec: progress.durationSec })
  }),
)

router.post(
  '/:id/markers',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const body = parseBody(
      z.object({
        timeSec: z.number().min(0),
        label: z.string().max(120).optional(),
        note: z.string().max(4000).optional(),
      }),
      req.body,
    )
    const file = await db().studyFile.findFirst({ where: { id: req.params.id, userId: user.id } })
    if (!file) throw new HttpError(404, 'Arquivo não encontrado.')
    const marker = await db().audioMarker.create({
      data: { fileId: file.id, userId: user.id, timeSec: body.timeSec, label: body.label ?? '', note: body.note ?? '' },
    })
    res.status(201).json({ ...marker, createdAt: marker.createdAt.toISOString() })
  }),
)

router.patch(
  '/:id/markers/:markerId',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const body = parseBody(z.object({ label: z.string().max(120).optional(), note: z.string().max(4000).optional(), pinned: z.boolean().optional() }), req.body)
    const marker = await db().audioMarker.findFirst({ where: { id: req.params.markerId, fileId: req.params.id, userId: user.id } })
    if (!marker) throw new HttpError(404, 'Marcador não encontrado.')
    const updated = await db().audioMarker.update({
      where: { id: marker.id },
      data: { label: body.label ?? marker.label, note: body.note ?? marker.note, pinned: body.pinned ?? marker.pinned },
    })
    res.json({ ...updated, createdAt: updated.createdAt.toISOString() })
  }),
)

router.delete(
  '/:id/markers/:markerId',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const marker = await db().audioMarker.findFirst({ where: { id: req.params.markerId, fileId: req.params.id, userId: user.id } })
    if (!marker) throw new HttpError(404, 'Marcador não encontrado.')
    await db().audioMarker.delete({ where: { id: marker.id } })
    res.status(204).end()
  }),
)

function parseMaybeList(value: unknown) {
  if (Array.isArray(value)) return value.map(String)
  if (typeof value !== 'string' || !value.trim()) return []
  try {
    const parsed = JSON.parse(value)
    if (!Array.isArray(parsed)) throw new Error('lista')
    return parsed.map(String)
  } catch {
    return value.split(',').map((item) => item.trim()).filter(Boolean)
  }
}

export default router
