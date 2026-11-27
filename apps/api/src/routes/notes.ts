import { Router } from 'express'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { logActivity } from '../lib/activity'
import { currentUser, requireAuth } from '../lib/auth'
import { HttpError } from '../lib/errors'
import { idList, parseBody, tagList, tiptapSchema, wrap } from '../lib/http'
import { assertCategories, assertNotes, syncTags } from '../lib/ownership'
import { presentNoteSummary } from '../lib/present'
import { db } from '../lib/prisma'
import { buildSearch, emptyDoc, fold, textFromTiptap } from '../lib/text'

const router = Router()
router.use(requireAuth)

const noteInclude = {
  tags: { include: { tag: true } },
  categories: { include: { category: true } },
  comments: { orderBy: { createdAt: 'asc' as const } },
  outgoing: { include: { to: { select: { id: true, title: true } } } },
  incoming: { include: { from: { select: { id: true, title: true } } } },
}

function detail(note: Prisma.NoteGetPayload<{ include: typeof noteInclude }>) {
  return {
    ...presentNoteSummary(note),
    content: note.content,
    contentText: note.contentText,
    comments: note.comments.map((comment) => ({
      id: comment.id,
      body: comment.body,
      createdAt: comment.createdAt.toISOString(),
      updatedAt: comment.updatedAt.toISOString(),
    })),
    links: note.outgoing.map((link) => link.to),
    backlinks: note.incoming.map((link) => link.from),
  }
}

router.get(
  '/',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const query = z
      .object({
        q: z.string().optional(),
        categoryId: z.string().optional(),
        tag: z.string().optional(),
        pinned: z.enum(['0', '1']).optional(),
        archived: z.enum(['0', '1']).optional(),
        take: z.coerce.number().int().min(1).max(100).optional(),
        skip: z.coerce.number().int().min(0).optional(),
      })
      .parse(req.query)
    const where: Prisma.NoteWhereInput = {
      userId: user.id,
      archived: query.archived === '1',
      ...(query.pinned === '1' ? { pinned: true } : {}),
      ...(query.q ? { searchText: { contains: fold(query.q) } } : {}),
      ...(query.categoryId ? { categories: { some: { categoryId: query.categoryId } } } : {}),
      ...(query.tag ? { tags: { some: { tag: { name: query.tag.toLowerCase() } } } } : {}),
    }
    const take = query.take ?? 40
    const skip = query.skip ?? 0
    const [total, items] = await Promise.all([
      db().note.count({ where }),
      db().note.findMany({ where, include: { tags: { include: { tag: true } }, categories: { include: { category: true } } }, orderBy: [{ pinned: 'desc' }, { updatedAt: 'desc' }], take, skip }),
    ])
    res.json({ total, items: items.map(presentNoteSummary) })
  }),
)

router.post(
  '/',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const body = parseBody(
      z.object({
        title: z.string().trim().min(1).max(200).optional(),
        content: tiptapSchema.optional(),
        categoryIds: idList.optional(),
        tags: tagList.optional(),
      }),
      req.body,
    )
    const categoryIds = await assertCategories(user.id, body.categoryIds ?? [])
    const tags = await syncTags(user.id, body.tags ?? [])
    const title = body.title || 'Sem título'
    const content = body.content ?? emptyDoc()
    const contentText = textFromTiptap(content)
    const note = await db().note.create({
      data: {
        userId: user.id,
        title,
        content: content as Prisma.InputJsonValue,
        contentText,
        searchText: buildSearch(title, contentText, ...tags.map((tag) => tag.name)),
        categories: { create: categoryIds.map((categoryId) => ({ categoryId })) },
        tags: { create: tags.map((tag) => ({ tagId: tag.id })) },
        revisions: { create: { version: 1, title, content: content as Prisma.InputJsonValue } },
      },
      include: noteInclude,
    })
    await logActivity(user.id, 'create', 'note', note.id, `Nota criada: ${note.title}`)
    res.status(201).json(detail(note))
  }),
)

router.get(
  '/:id',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const note = await db().note.findFirst({ where: { id: req.params.id, userId: user.id }, include: noteInclude })
    if (!note) throw new HttpError(404, 'Nota não encontrada.')
    res.json(detail(note))
  }),
)

router.patch(
  '/:id',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const body = parseBody(
      z.object({
        version: z.number().int(),
        force: z.boolean().optional(),
        title: z.string().trim().min(1).max(200).optional(),
        content: tiptapSchema.optional(),
        pinned: z.boolean().optional(),
        archived: z.boolean().optional(),
        categoryIds: idList.optional(),
        tags: tagList.optional(),
        linkedNoteIds: idList.optional(),
      }),
      req.body,
    )
    const categoryIds = body.categoryIds ? await assertCategories(user.id, body.categoryIds) : undefined
    const tags = body.tags ? await syncTags(user.id, body.tags) : undefined
    const linkIds = body.linkedNoteIds ? (await assertNotes(user.id, body.linkedNoteIds)).filter((id) => id !== req.params.id) : undefined
    const noteId = req.params.id
    const updated = await db().$transaction(async (tx) => {
      const current = await tx.note.findFirst({ where: { id: noteId, userId: user.id }, include: { tags: { include: { tag: true } } } })
      if (!current) throw new HttpError(404, 'Nota não encontrada.')
      if (!body.force && current.version !== body.version) {
        throw new HttpError(409, 'Esta nota foi alterada em outro lugar. Recarregue ou substitua a versão salva.', { conflict: true })
      }
      const title = body.title ?? current.title
      const content = (body.content ?? current.content) as Prisma.InputJsonValue
      const contentText = textFromTiptap(content)
      const tagNames = tags ? tags.map((tag) => tag.name) : current.tags.map((item) => item.tag.name)
      const saved = await tx.note.updateMany({
        where: { id: noteId, userId: user.id, ...(body.force ? {} : { version: body.version }) },
        data: {
          title,
          content,
          contentText,
          searchText: buildSearch(title, contentText, ...tagNames),
          pinned: body.pinned ?? current.pinned,
          archived: body.archived ?? current.archived,
          version: { increment: 1 },
        },
      })
      if (saved.count !== 1) throw new HttpError(409, 'Esta nota foi alterada em outro lugar. Recarregue ou substitua a versão salva.', { conflict: true })
      if (categoryIds) {
        await tx.noteCategory.deleteMany({ where: { noteId, categoryId: { notIn: categoryIds.length ? categoryIds : ['__none__'] } } })
        const existing = await tx.noteCategory.findMany({ where: { noteId } })
        const have = new Set(existing.map((item) => item.categoryId))
        const missing = categoryIds.filter((id) => !have.has(id))
        if (missing.length) await tx.noteCategory.createMany({ data: missing.map((categoryId) => ({ noteId, categoryId })) })
      }
      if (tags) {
        await tx.noteTag.deleteMany({ where: { noteId } })
        if (tags.length) await tx.noteTag.createMany({ data: tags.map((tag) => ({ noteId, tagId: tag.id })) })
      }
      if (linkIds) {
        await tx.noteLink.deleteMany({ where: { fromId: noteId } })
        if (linkIds.length) await tx.noteLink.createMany({ data: linkIds.map((toId) => ({ fromId: noteId, toId })) })
      }
      const fresh = await tx.note.findFirstOrThrow({ where: { id: noteId } })
      await tx.noteRevision.create({ data: { noteId, version: fresh.version, title, content } })
      const old = await tx.noteRevision.findMany({ where: { noteId }, orderBy: { version: 'desc' }, skip: 20, select: { id: true } })
      if (old.length) await tx.noteRevision.deleteMany({ where: { id: { in: old.map((item) => item.id) } } })
      return tx.note.findFirstOrThrow({ where: { id: noteId }, include: noteInclude })
    })
    res.json(detail(updated))
  }),
)

router.delete(
  '/:id',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const note = await db().note.findFirst({ where: { id: req.params.id, userId: user.id } })
    if (!note) throw new HttpError(404, 'Nota não encontrada.')
    await db().note.delete({ where: { id: note.id } })
    await logActivity(user.id, 'delete', 'note', note.id, `Nota removida: ${note.title}`)
    res.status(204).end()
  }),
)

router.get(
  '/:id/revisions',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const note = await db().note.findFirst({ where: { id: req.params.id, userId: user.id }, select: { id: true } })
    if (!note) throw new HttpError(404, 'Nota não encontrada.')
    const items = await db().noteRevision.findMany({
      where: { noteId: note.id },
      orderBy: { version: 'desc' },
      select: { version: true, title: true, createdAt: true },
    })
    res.json({ items })
  }),
)

router.post(
  '/:id/revisions/:version/restore',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const version = Number(req.params.version)
    const note = await db().note.findFirst({ where: { id: req.params.id, userId: user.id }, include: { tags: { include: { tag: true } } } })
    if (!note) throw new HttpError(404, 'Nota não encontrada.')
    const revision = await db().noteRevision.findFirst({ where: { noteId: note.id, version } })
    if (!revision) throw new HttpError(404, 'Versão não encontrada.')
    const contentText = textFromTiptap(revision.content)
    const restored = await db().note.update({
      where: { id: note.id },
      data: {
        title: revision.title,
        content: revision.content as Prisma.InputJsonValue,
        contentText,
        searchText: buildSearch(revision.title, contentText, ...note.tags.map((item) => item.tag.name)),
        version: { increment: 1 },
      },
      include: noteInclude,
    })
    await db().noteRevision.create({
      data: { noteId: note.id, version: restored.version, title: restored.title, content: revision.content as Prisma.InputJsonValue },
    })
    res.json(detail(restored))
  }),
)

router.post(
  '/:id/comments',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const body = parseBody(z.object({ body: z.string().trim().min(1).max(2000) }), req.body)
    const note = await db().note.findFirst({ where: { id: req.params.id, userId: user.id } })
    if (!note) throw new HttpError(404, 'Nota não encontrada.')
    const comment = await db().noteComment.create({ data: { noteId: note.id, userId: user.id, body: body.body } })
    res.status(201).json({ id: comment.id, body: comment.body, createdAt: comment.createdAt.toISOString(), updatedAt: comment.updatedAt.toISOString() })
  }),
)

router.delete(
  '/:id/comments/:commentId',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const comment = await db().noteComment.findFirst({ where: { id: req.params.commentId, noteId: req.params.id, userId: user.id } })
    if (!comment) throw new HttpError(404, 'Comentário não encontrado.')
    await db().noteComment.delete({ where: { id: comment.id } })
    res.status(204).end()
  }),
)

export default router
