import { Router } from 'express'
import { z } from 'zod'
import { logActivity } from '../lib/activity'
import { currentUser, requireAuth } from '../lib/auth'
import { HttpError } from '../lib/errors'
import { colorSchema, iconSchema, parseBody, wrap } from '../lib/http'
import { presentCategory, presentFileSummary, presentNoteSummary } from '../lib/present'
import { db } from '../lib/prisma'
import { presentCard } from '../lib/review'
import { buildSearch, fold } from '../lib/text'

const router = Router()
router.use(requireAuth)

async function assertParent(userId: string, categoryId: string | null, parentId: string | null) {
  if (!parentId) return
  if (categoryId && parentId === categoryId) throw new HttpError(400, 'Uma categoria não pode ser pai dela mesma.')
  let current: string | null = parentId
  const seen = new Set<string>(categoryId ? [categoryId] : [])
  while (current) {
    if (seen.has(current)) throw new HttpError(400, 'Essa ligação criaria um ciclo entre categorias.')
    seen.add(current)
    const parent: { parentId: string | null } | null = await db().category.findFirst({
      where: { id: current, userId },
      select: { parentId: true },
    })
    if (!parent) throw new HttpError(400, 'A categoria pai não existe.')
    current = parent.parentId
  }
}

type CategoryNode = ReturnType<typeof presentCategory> & { children: CategoryNode[] }

function tree(items: ReturnType<typeof presentCategory>[]) {
  const nodes = new Map<string, CategoryNode>(items.map((item) => [item.id, { ...item, children: [] }]))
  const roots: CategoryNode[] = []
  for (const node of nodes.values()) {
    const parent = node.parentId ? nodes.get(node.parentId) : undefined
    if (parent) parent.children.push(node)
    else roots.push(node)
  }
  const sort = (list: CategoryNode[]) => {
    list.sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'pt'))
    list.forEach((item) => sort(item.children))
  }
  sort(roots)
  return roots
}

const categoryBody = z.object({
  name: z.string().trim().min(1, 'Informe o nome.').max(80),
  description: z.string().trim().max(500).optional(),
  icon: iconSchema.optional(),
  color: colorSchema.optional(),
  parentId: z.string().nullable().optional(),
  pinned: z.boolean().optional(),
  archived: z.boolean().optional(),
})

router.get(
  '/',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const archived = req.query.archived === '1'
    const items = await db().category.findMany({
      where: { userId: user.id, ...(archived ? {} : { archived: false }) },
      include: { _count: { select: { notes: true, files: true, cards: true } } },
      orderBy: [{ pinned: 'desc' }, { sortOrder: 'asc' }],
    })
    res.json({ items: items.map(presentCategory), tree: tree(items.map(presentCategory)) })
  }),
)

router.post(
  '/',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const body = parseBody(categoryBody, req.body)
    await assertParent(user.id, null, body.parentId ?? null)
    const last = await db().category.aggregate({
      where: { userId: user.id, parentId: body.parentId ?? null },
      _max: { sortOrder: true },
    })
    const category = await db().category.create({
      data: {
        userId: user.id,
        name: body.name,
        description: body.description ?? '',
        icon: body.icon ?? 'folder',
        color: body.color ?? '#1f6b4a',
        parentId: body.parentId ?? null,
        pinned: body.pinned ?? false,
        sortOrder: (last._max.sortOrder ?? -1) + 1,
        searchText: buildSearch(body.name, body.description),
      },
      include: { _count: { select: { notes: true, files: true, cards: true } } },
    })
    await logActivity(user.id, 'create', 'category', category.id, `Categoria criada: ${category.name}`)
    res.status(201).json(presentCategory(category))
  }),
)

router.patch(
  '/reorder',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const body = parseBody(z.object({ parentId: z.string().nullable(), orderedIds: z.array(z.string()).min(1).max(200) }), req.body)
    const siblings = await db().category.findMany({ where: { userId: user.id, parentId: body.parentId, id: { in: body.orderedIds } } })
    if (siblings.length !== new Set(body.orderedIds).size) throw new HttpError(400, 'A ordenação contém uma categoria inválida.')
    await db().$transaction(body.orderedIds.map((id, index) => db().category.update({ where: { id }, data: { sortOrder: index } })))
    res.json({ ok: true })
  }),
)

router.get(
  '/:id',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const category = await db().category.findFirst({
      where: { id: req.params.id, userId: user.id },
      include: { _count: { select: { notes: true, files: true, cards: true } } },
    })
    if (!category) throw new HttpError(404, 'Categoria não encontrada.')
    const query = typeof req.query.q === 'string' ? req.query.q : ''
    const folded = query ? fold(query) : ''
    const [children, notes, files, cards] = await Promise.all([
      db().category.findMany({
        where: { userId: user.id, parentId: category.id, archived: false },
        include: { _count: { select: { notes: true, files: true, cards: true } } },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      }),
      db().noteCategory.findMany({
        where: { categoryId: category.id, note: { userId: user.id, archived: false, ...(folded ? { searchText: { contains: folded } } : {}) } },
        orderBy: [{ sortOrder: 'asc' }, { note: { updatedAt: 'desc' } }],
        include: { note: { include: { tags: { include: { tag: true } }, categories: { include: { category: true } } } } },
      }),
      db().fileCategory.findMany({
        where: { categoryId: category.id, file: { userId: user.id, kind: 'library', ...(folded ? { searchText: { contains: folded } } : {}) } },
        orderBy: [{ sortOrder: 'asc' }, { file: { updatedAt: 'desc' } }],
        include: { file: { include: { tags: { include: { tag: true } }, categories: { include: { category: true } } } } },
      }),
      db().cardCategory.findMany({
        where: { categoryId: category.id, card: { userId: user.id, ...(folded ? { searchText: { contains: folded } } : {}) } },
        orderBy: [{ sortOrder: 'asc' }, { card: { updatedAt: 'desc' } }],
        include: { card: { include: { tags: { include: { tag: true } }, categories: { include: { category: true } } } } },
      }),
    ])
    res.json({
      category: presentCategory(category),
      children: children.map(presentCategory),
      notes: notes.map((item) => ({ sortOrder: item.sortOrder, ...presentNoteSummary(item.note) })),
      files: files.map((item) => ({ sortOrder: item.sortOrder, ...presentFileSummary(item.file) })),
      cards: cards.map((item) => ({ sortOrder: item.sortOrder, ...presentCard(item.card) })),
    })
  }),
)

router.patch(
  '/:id',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const body = parseBody(categoryBody.partial(), req.body)
    const current = await db().category.findFirst({ where: { id: req.params.id, userId: user.id } })
    if (!current) throw new HttpError(404, 'Categoria não encontrada.')
    if (body.parentId !== undefined) await assertParent(user.id, current.id, body.parentId)
    const name = body.name ?? current.name
    const description = body.description ?? current.description
    const category = await db().category.update({
      where: { id: current.id },
      data: {
        name,
        description,
        icon: body.icon ?? current.icon,
        color: body.color ?? current.color,
        parentId: body.parentId === undefined ? current.parentId : body.parentId,
        pinned: body.pinned ?? current.pinned,
        archived: body.archived ?? current.archived,
        searchText: buildSearch(name, description),
      },
      include: { _count: { select: { notes: true, files: true, cards: true } } },
    })
    if (body.archived !== undefined) await logActivity(user.id, body.archived ? 'archive' : 'restore', 'category', category.id, category.name)
    res.json(presentCategory(category))
  }),
)

router.delete(
  '/:id',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const current = await db().category.findFirst({ where: { id: req.params.id, userId: user.id } })
    if (!current) throw new HttpError(404, 'Categoria não encontrada.')
    await db().$transaction([
      db().category.updateMany({ where: { userId: user.id, parentId: current.id }, data: { parentId: current.parentId } }),
      db().category.delete({ where: { id: current.id } }),
    ])
    await logActivity(user.id, 'delete', 'category', current.id, `Categoria removida: ${current.name}`)
    res.status(204).end()
  }),
)

router.patch(
  '/:id/items',
  wrap(async (req, res) => {
    const { user } = currentUser(req)
    const body = parseBody(
      z.object({ kind: z.enum(['note', 'file', 'card']), orderedIds: z.array(z.string()).max(500) }),
      req.body,
    )
    const category = await db().category.findFirst({ where: { id: req.params.id, userId: user.id } })
    if (!category) throw new HttpError(404, 'Categoria não encontrada.')
    await db().$transaction(
      body.orderedIds.map((id, index) => {
        if (body.kind === 'note') return db().noteCategory.update({ where: { noteId_categoryId: { noteId: id, categoryId: category.id } }, data: { sortOrder: index } })
        if (body.kind === 'file') return db().fileCategory.update({ where: { fileId_categoryId: { fileId: id, categoryId: category.id } }, data: { sortOrder: index } })
        return db().cardCategory.update({ where: { cardId_categoryId: { cardId: id, categoryId: category.id } }, data: { sortOrder: index } })
      }),
    )
    res.json({ ok: true })
  }),
)

export default router
