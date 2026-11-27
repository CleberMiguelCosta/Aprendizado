import { db } from './prisma'
import { fold } from './text'
import { dayKey, shiftDay, zonedDayRange } from './time'
import { presentCard, type CardWithRelations } from './review'
import { presentCategory, presentFileSummary, presentNoteSummary } from './present'

const noteLinks = { tags: { include: { tag: true } }, categories: { include: { category: true } } }
const fileLinks = { tags: { include: { tag: true } }, categories: { include: { category: true } } }

export async function globalSearch(
  userId: string,
  filters: { q: string; type?: string; categoryId?: string; from?: string; to?: string },
) {
  const folded = fold(filters.q)
  const type = filters.type || ''
  const createdAt =
    filters.from || filters.to
      ? {
          ...(filters.from ? { gte: new Date(filters.from) } : {}),
          ...(filters.to ? { lte: new Date(`${filters.to}T23:59:59.999Z`) } : {}),
        }
      : undefined
  const want = (name: string) => !type || type === name
  const [notes, files, cards, categories, tags, transcripts] = await Promise.all([
    want('note')
      ? db().note.findMany({
          where: {
            userId,
            archived: false,
            searchText: { contains: folded },
            ...(createdAt ? { updatedAt: createdAt } : {}),
            ...(filters.categoryId ? { categories: { some: { categoryId: filters.categoryId } } } : {}),
          },
          include: noteLinks,
          orderBy: { updatedAt: 'desc' },
          take: 20,
        })
      : [],
    want('file') || type === 'transcript'
      ? db().studyFile.findMany({
          where: {
            userId,
            kind: 'library',
            ...(type === 'transcript'
              ? { transcript: { is: { status: 'READY' } } }
              : { searchText: { contains: folded } }),
            ...(createdAt ? { updatedAt: createdAt } : {}),
            ...(filters.categoryId ? { categories: { some: { categoryId: filters.categoryId } } } : {}),
          },
          include: { ...fileLinks, transcript: { select: { text: true, status: true } } },
          orderBy: { updatedAt: 'desc' },
          take: want('transcript') ? 100 : 20,
        })
      : [],
    want('card')
      ? db().card.findMany({
          where: {
            userId,
            searchText: { contains: folded },
            ...(createdAt ? { updatedAt: createdAt } : {}),
            ...(filters.categoryId ? { categories: { some: { categoryId: filters.categoryId } } } : {}),
          },
          include: { tags: { include: { tag: true } }, categories: { include: { category: true } } },
          orderBy: { updatedAt: 'desc' },
          take: 20,
        })
      : [],
    want('category')
      ? db().category.findMany({
          where: {
            userId,
            searchText: { contains: folded },
            ...(createdAt ? { createdAt } : {}),
          },
          orderBy: { name: 'asc' },
          take: 20,
        })
      : [],
    want('tag') ? db().tag.findMany({ where: { userId }, orderBy: { name: 'asc' } }) : [],
    Promise.resolve([]),
  ])
  const visibleFiles = type === 'transcript'
    ? files.filter((file) => fold(file.transcript?.text || '').includes(folded)).slice(0, 20)
    : files
  return {
    notes: notes.map(presentNoteSummary),
    files: visibleFiles.map((file) => ({
      ...presentFileSummary(file),
      transcriptMatch: fold(file.transcript?.text || '').includes(folded),
    })),
    cards: cards.map((card) => presentCard(card as CardWithRelations)),
    categories: categories.map(presentCategory),
    tags: tags.filter((tag) => fold(tag.name).includes(folded)).slice(0, 20).map((tag) => ({ id: tag.id, name: tag.name })),
    transcripts: transcripts,
  }
}

export async function statistics(userId: string, timezone: string, days: number) {
  const today = dayKey(new Date(), timezone)
  const startDay = shiftDay(today, -(days - 1))
  const start = zonedDayRange(startDay, timezone).start
  const logs = await db().reviewLog.findMany({
    where: { userId, reviewedAt: { gte: start } },
    select: { rating: true, reviewedAt: true, cardId: true, card: { select: { front: true, categories: { select: { category: true } } } } },
  })
  const times = await db().studyTime.findMany({ where: { userId, day: { gte: startDay, lte: today } } })
  const timeByDay = new Map(times.map((item) => [item.day, item.seconds]))
  const reviewByDay = new Map<string, { reviews: number; remembered: number; success: number }>()
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    reviewByDay.set(shiftDay(today, -offset), { reviews: 0, remembered: 0, success: 0 })
  }
  const cardCounts = new Map<string, { front: string; count: number; again: number }>()
  const categoryCounts = new Map<string, { id: string; name: string; color: string; reviews: number }>()
  for (const log of logs) {
    const key = dayKey(log.reviewedAt, timezone)
    const bucket = reviewByDay.get(key)
    if (bucket) {
      bucket.reviews += 1
      if (log.rating > 1) bucket.remembered += 1
      if (log.rating >= 3) bucket.success += 1
    }
    const card = cardCounts.get(log.cardId) ?? { front: log.card.front, count: 0, again: 0 }
    card.count += 1
    if (log.rating === 1) card.again += 1
    cardCounts.set(log.cardId, card)
    for (const link of log.card.categories) {
      const current = categoryCounts.get(link.category.id) ?? { ...link.category, reviews: 0 }
      current.reviews += 1
      categoryCounts.set(link.category.id, current)
    }
  }
  const total = logs.length
  const success = logs.filter((log) => log.rating >= 3).length
  const remembered = logs.filter((log) => log.rating > 1).length
  const hardest = await db().card.findMany({
    where: { userId, lapses: { gt: 0 } },
    orderBy: [{ lapses: 'desc' }, { difficulty: 'desc' }],
    take: 6,
    select: { id: true, front: true, lapses: true, difficulty: true, state: true },
  })
  return {
    days,
    totalReviews: total,
    successRate: total ? success / total : null,
    retentionRate: total ? remembered / total : null,
    studyByDay: [...reviewByDay.keys()].map((day) => ({ day, seconds: timeByDay.get(day) ?? 0 })),
    retentionByDay: [...reviewByDay.entries()].map(([day, bucket]) => ({
      day,
      reviews: bucket.reviews,
      rate: bucket.reviews ? bucket.remembered / bucket.reviews : null,
    })),
    calendar: [...reviewByDay.entries()].map(([day, bucket]) => ({
      day,
      reviews: bucket.reviews,
      seconds: timeByDay.get(day) ?? 0,
    })),
    mostReviewed: [...cardCounts.entries()]
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 6)
      .map(([id, value]) => ({ id, front: value.front, count: value.count })),
    hardest,
    categories: [...categoryCounts.values()].sort((a, b) => b.reviews - a.reviews).slice(0, 6),
  }
}
