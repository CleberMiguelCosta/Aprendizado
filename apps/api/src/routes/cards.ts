import { Router } from 'express'
import { z } from 'zod'
import { logActivity } from '../lib/activity'
import { currentUser, requireAuth } from '../lib/auth'
import { HttpError } from '../lib/errors'
import { blankCard } from '../lib/fsrs'
import { idList, parseBody, tagList, wrap } from '../lib/http'
import { assertCategories, assertFiles, assertNotes, syncTags } from '../lib/ownership'
import { db } from '../lib/prisma'
import { cardStateWhere, presentCard } from '../lib/review'
import { buildSearch, fold } from '../lib/text'

const router = Router()
router.use(requireAuth)

const include = { tags: { include: { tag: true } }, categories: { include: { category: true } } }

const cardBody = z.object({
  front: z.string().trim().min(1, 'Escreva a pergunta.').max(4000),
  back: z.string().trim().min(1, 'Escreva a resposta.').max(8000),
  categoryIds: idList.optional(),
  tags: tagList.optional(),
  imageFileId: z.string().nullable().optional(),
  audioFileId: z.string().nullable().optional(),
  sourceNoteId: z.string().nullable().optional(),
  sourceFileId: z.string().nullable().optional(),
  pinned: z.boolean().optional(),
  suspended: z.boolean().optional(),
})

async function media(userId: string, imageFileId?: string | null, audioFileId?: string | null) {
  if (imageFileId) {
    const file = await db().studyFile.findFirst({ where: { id: imageFileId, userId } })
    if (!file?.mimeType.startsWith('image/')) throw new HttpError(400, 'A imagem do cartão é inválida.')
  }
  if (audioFileId) {
    const file = await db().studyFile.findFirst({ where: { id: audioFileId, userId } })
    if (!file?.mimeType.startsWith('audio/')) throw new HttpError(400, 'O áudio do cartão é inválido.')
  }
}

router.get(
  '/',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const state = cardStateWhere(typeof req.query.state === 'string' ? req.query.state : undefined)
    const q = typeof req.query.q === 'string' ? req.query.q : ''
    const items = await db().card.findMany({
      where: {
        userId: user.id,
        ...(state ? { state } : {}),
        ...(req.query.suspended === '1' ? { suspended: true } : req.query.suspended === '0' ? { suspended: false } : {}),
        ...(req.query.due === '1' ? { suspended: false, due: { lte: new Date() }, state: { not: 'NEW' } } : {}),
        ...(q ? { searchText: { contains: fold(q) } } : {}),
        ...(typeof req.query.categoryId === 'string' ? { categories: { some: { categoryId: req.query.categoryId } } } : {}),
      },
      include,
      orderBy: [{ pinned: 'desc' }, { due: 'asc' }],
      take: 100,
    })
    res.json({ items: items.map(presentCard) })
  }),
)

router.post(
  '/',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const body = parseBody(cardBody, req.body)
    const created = await createCards(user.id, [body])
    await logActivity(user.id, 'create', 'card', created[0].id, `Cartão criado: ${created[0].front.slice(0, 80)}`)
    res.status(201).json(created[0])
  }),
)

router.post(
  '/batch',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const body = parseBody(z.object({ cards: z.array(cardBody).min(1).max(30) }), req.body)
    const created = await createCards(user.id, body.cards)
    await logActivity(user.id, 'create', 'card', '', `${created.length} cartões confirmados`)
    res.status(201).json({ items: created })
  }),
)

async function createCards(userId: string, cards: z.infer<typeof cardBody>[]) {
  const created = []
  for (const body of cards) {
    const categoryIds = await assertCategories(userId, body.categoryIds ?? [])
    const tags = await syncTags(userId, body.tags ?? [])
    await media(userId, body.imageFileId, body.audioFileId)
    if (body.sourceNoteId) await assertNotes(userId, [body.sourceNoteId])
    if (body.sourceFileId) await assertFiles(userId, [body.sourceFileId])
    const memory = blankCard()
    const card = await db().card.create({
      data: {
        userId,
        front: body.front,
        back: body.back,
        searchText: buildSearch(body.front, body.back, ...tags.map((tag) => tag.name)),
        imageFileId: body.imageFileId || null,
        audioFileId: body.audioFileId || null,
        sourceNoteId: body.sourceNoteId || null,
        sourceFileId: body.sourceFileId || null,
        pinned: body.pinned ?? false,
        suspended: body.suspended ?? false,
        due: memory.due,
        stability: memory.stability,
        difficulty: memory.difficulty,
        elapsedDays: memory.elapsedDays,
        scheduledDays: memory.scheduledDays,
        learningSteps: memory.learningSteps,
        reps: memory.reps,
        lapses: memory.lapses,
        state: memory.state,
        categories: { create: categoryIds.map((categoryId) => ({ categoryId })) },
        tags: { create: tags.map((tag) => ({ tagId: tag.id })) },
      },
      include,
    })
    created.push(presentCard(card))
  }
  return created
}

router.get(
  '/:id',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const card = await db().card.findFirst({
      where: { id: req.params.id, userId: user.id },
      include: { ...include, reviews: { orderBy: { reviewedAt: 'desc' }, take: 30 } },
    })
    if (!card) throw new HttpError(404, 'Cartão não encontrado.')
    res.json(presentCard(card))
  }),
)

router.patch(
  '/:id',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const body = parseBody(cardBody.partial(), req.body)
    const current = await db().card.findFirst({ where: { id: req.params.id, userId: user.id }, include: { tags: { include: { tag: true } } } })
    if (!current) throw new HttpError(404, 'Cartão não encontrado.')
    const categoryIds = body.categoryIds ? await assertCategories(user.id, body.categoryIds) : undefined
    const tags = body.tags ? await syncTags(user.id, body.tags) : undefined
    await media(user.id, body.imageFileId, body.audioFileId)
    if (body.sourceNoteId) await assertNotes(user.id, [body.sourceNoteId])
    if (body.sourceFileId) await assertFiles(user.id, [body.sourceFileId])
    const front = body.front ?? current.front
    const back = body.back ?? current.back
    const tagNames = tags ? tags.map((tag) => tag.name) : current.tags.map((item) => item.tag.name)
    const card = await db().card.update({
      where: { id: current.id },
      data: {
        front,
        back,
        searchText: buildSearch(front, back, ...tagNames),
        pinned: body.pinned ?? current.pinned,
        suspended: body.suspended ?? current.suspended,
        imageFileId: body.imageFileId === undefined ? current.imageFileId : body.imageFileId,
        audioFileId: body.audioFileId === undefined ? current.audioFileId : body.audioFileId,
        sourceNoteId: body.sourceNoteId === undefined ? current.sourceNoteId : body.sourceNoteId,
        sourceFileId: body.sourceFileId === undefined ? current.sourceFileId : body.sourceFileId,
      },
      include,
    })
    if (categoryIds) {
      await db().cardCategory.deleteMany({ where: { cardId: card.id } })
      if (categoryIds.length) await db().cardCategory.createMany({ data: categoryIds.map((categoryId) => ({ cardId: card.id, categoryId })) })
    }
    if (tags) {
      await db().cardTag.deleteMany({ where: { cardId: card.id } })
      if (tags.length) await db().cardTag.createMany({ data: tags.map((tag) => ({ cardId: card.id, tagId: tag.id })) })
    }
    const fresh = await db().card.findFirstOrThrow({ where: { id: card.id }, include })
    if (body.suspended !== undefined) await logActivity(user.id, body.suspended ? 'suspend' : 'resume', 'card', card.id, front.slice(0, 80))
    res.json(presentCard(fresh))
  }),
)

router.post(
  '/:id/reset',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const memory = blankCard()
    const result = await db().card.updateMany({
      where: { id: req.params.id, userId: user.id },
      data: { ...memory, lastReview: null, suspended: false },
    })
    if (result.count !== 1) throw new HttpError(404, 'Cartão não encontrado.')
    const card = await db().card.findFirstOrThrow({ where: { id: req.params.id }, include })
    res.json(presentCard(card))
  }),
)

router.delete(
  '/:id',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const card = await db().card.findFirst({ where: { id: req.params.id, userId: user.id } })
    if (!card) throw new HttpError(404, 'Cartão não encontrado.')
    await db().card.delete({ where: { id: card.id } })
    await logActivity(user.id, 'delete', 'card', card.id, `Cartão removido: ${card.front.slice(0, 80)}`)
    res.status(204).end()
  }),
)

export default router
