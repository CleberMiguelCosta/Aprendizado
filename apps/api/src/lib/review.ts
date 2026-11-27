import type { Card, CardState, Prisma, ReviewLog } from '@prisma/client'
import { HttpError } from './errors'
import { blankCard, previewIntervals, schedule, type SchedulerSettings } from './fsrs'
import { db } from './prisma'
import { dayKey, zonedDayRange } from './time'

const cardInclude = {
  tags: { include: { tag: true } },
  categories: { include: { category: true } },
} satisfies Prisma.CardInclude

export type CardWithRelations = Prisma.CardGetPayload<{ include: typeof cardInclude }>

export function presentCard(card: CardWithRelations & { reviews?: ReviewLog[] }) {
  return {
    id: card.id,
    front: card.front,
    back: card.back,
    state: card.state,
    due: card.due.toISOString(),
    stability: card.stability,
    difficulty: card.difficulty,
    reps: card.reps,
    lapses: card.lapses,
    scheduledDays: card.scheduledDays,
    elapsedDays: card.elapsedDays,
    learningSteps: card.learningSteps,
    suspended: card.suspended,
    pinned: card.pinned,
    imageFileId: card.imageFileId,
    audioFileId: card.audioFileId,
    sourceNoteId: card.sourceNoteId,
    sourceFileId: card.sourceFileId,
    imageUrl: card.imageFileId ? `/api/files/${card.imageFileId}/content` : null,
    audioUrl: card.audioFileId ? `/api/files/${card.audioFileId}/content` : null,
    createdAt: card.createdAt.toISOString(),
    updatedAt: card.updatedAt.toISOString(),
    lastAccessedAt: card.lastAccessedAt.toISOString(),
    lastReview: card.lastReview?.toISOString() ?? null,
    tags: card.tags.map((item) => item.tag.name),
    categories: card.categories.map((item) => item.category),
    reviews: card.reviews?.map((log) => ({
      id: log.id,
      rating: log.rating,
      stateBefore: log.stateBefore,
      stateAfter: log.stateAfter,
      dueAfter: log.dueAfter.toISOString(),
      durationMs: log.durationMs,
      reviewedAt: log.reviewedAt.toISOString(),
    })),
  }
}

function memoryOf(card: Card) {
  return {
    due: card.due,
    stability: card.stability,
    difficulty: card.difficulty,
    elapsedDays: card.elapsedDays,
    scheduledDays: card.scheduledDays,
    learningSteps: card.learningSteps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    lastReview: card.lastReview,
  }
}

export async function reviewCounts(userId: string, settings: SchedulerSettings & { timezone: string; dailyNewCardLimit: number; dailyReviewLimit: number }) {
  const now = new Date()
  const { start, end } = zonedDayRange(dayKey(now, settings.timezone), settings.timezone)
  const [learning, reviewDue, newPool, newToday, reviewsToday] = await Promise.all([
    db().card.count({ where: { userId, suspended: false, state: { in: ['LEARNING', 'RELEARNING'] }, due: { lte: now } } }),
    db().card.count({ where: { userId, suspended: false, state: 'REVIEW', due: { lte: end } } }),
    db().card.count({ where: { userId, suspended: false, state: 'NEW' } }),
    db().reviewLog.count({ where: { userId, stateBefore: 'NEW', reviewedAt: { gte: start, lte: end } } }),
    db().reviewLog.count({ where: { userId, stateBefore: 'REVIEW', reviewedAt: { gte: start, lte: end } } }),
  ])
  const newRemaining = Math.max(0, settings.dailyNewCardLimit - newToday)
  const reviewRemaining = Math.max(0, settings.dailyReviewLimit - reviewsToday)
  const newCards = Math.min(newPool, newRemaining)
  const review = Math.min(reviewDue, reviewRemaining)
  return {
    learning,
    review,
    newCards,
    pending: learning + review + newCards,
    newRemaining,
    reviewRemaining,
  }
}

async function pickCard(userId: string, settings: SchedulerSettings & { timezone: string; dailyNewCardLimit: number; dailyReviewLimit: number }) {
  const now = new Date()
  const counts = await reviewCounts(userId, settings)
  const { end } = zonedDayRange(dayKey(now, settings.timezone), settings.timezone)
  const learning = await db().card.findFirst({
    where: { userId, suspended: false, state: { in: ['LEARNING', 'RELEARNING'] }, due: { lte: now } },
    orderBy: { due: 'asc' },
    include: cardInclude,
  })
  if (learning) return { card: learning, counts }
  if (counts.reviewRemaining > 0) {
    const review = await db().card.findFirst({
      where: { userId, suspended: false, state: 'REVIEW', due: { lte: end } },
      orderBy: { due: 'asc' },
      include: cardInclude,
    })
    if (review) return { card: review, counts }
  }
  if (counts.newRemaining > 0) {
    const fresh = await db().card.findFirst({
      where: { userId, suspended: false, state: 'NEW' },
      orderBy: { createdAt: 'asc' },
      include: cardInclude,
    })
    if (fresh) return { card: fresh, counts }
  }
  const upcoming = await db().card.findFirst({
    where: { userId, suspended: false, state: { not: 'NEW' } },
    orderBy: { due: 'asc' },
    select: { due: true },
  })
  return { card: null, counts, nextDue: upcoming?.due.toISOString() ?? null }
}

export async function nextReview(userId: string, settings: SchedulerSettings & { timezone: string; dailyNewCardLimit: number; dailyReviewLimit: number }) {
  const picked = await pickCard(userId, settings)
  if (!picked.card) return { done: true as const, counts: picked.counts, nextDue: picked.nextDue ?? null }
  const now = new Date()
  return {
    done: false as const,
    counts: picked.counts,
    card: presentCard(picked.card),
    previews: previewIntervals(memoryOf(picked.card), now, settings),
  }
}

export async function rateCard(
  userId: string,
  cardId: string,
  rating: 1 | 2 | 3 | 4,
  updatedAt: string,
  durationMs: number,
  settings: SchedulerSettings & { timezone: string; dailyNewCardLimit: number; dailyReviewLimit: number },
) {
  const now = new Date()
  const logId = await db().$transaction(async (tx) => {
    const current = await tx.card.findFirst({ where: { id: cardId, userId } })
    if (!current) throw new HttpError(404, 'Cartão não encontrado.')
    if (current.suspended) throw new HttpError(400, 'Este cartão está suspenso.')
    if (current.updatedAt.toISOString() !== updatedAt) {
      throw new HttpError(409, 'Este cartão já foi revisado em outra sessão.')
    }
    const next = schedule(memoryOf(current), rating, now, settings)
    const saved = await tx.card.updateMany({
      where: { id: cardId, userId, updatedAt: current.updatedAt },
      data: {
        due: next.due,
        stability: next.stability,
        difficulty: next.difficulty,
        elapsedDays: next.elapsedDays,
        scheduledDays: next.scheduledDays,
        learningSteps: next.learningSteps,
        reps: next.reps,
        lapses: next.lapses,
        state: next.state,
        lastReview: now,
      },
    })
    if (saved.count !== 1) throw new HttpError(409, 'Este cartão já foi revisado em outra sessão.')
    const log = await tx.reviewLog.create({
      data: {
        userId,
        cardId,
        rating,
        stateBefore: current.state,
        stateAfter: next.state,
        dueBefore: current.due,
        dueAfter: next.due,
        stabilityBefore: current.stability,
        stabilityAfter: next.stability,
        difficultyBefore: current.difficulty,
        difficultyAfter: next.difficulty,
        repsBefore: current.reps,
        repsAfter: next.reps,
        lapsesBefore: current.lapses,
        lapsesAfter: next.lapses,
        elapsedBefore: current.elapsedDays,
        scheduledBefore: current.scheduledDays,
        stepsBefore: current.learningSteps,
        durationMs,
        reviewedAt: now,
      },
    })
    return log.id
  })
  const next = await nextReview(userId, settings)
  return { undoId: logId, ...next }
}

export async function undoReview(
  userId: string,
  logId: string,
  settings: SchedulerSettings & { timezone: string; dailyNewCardLimit: number; dailyReviewLimit: number },
) {
  await db().$transaction(async (tx) => {
    const log = await tx.reviewLog.findFirst({ where: { id: logId, userId } })
    if (!log) throw new HttpError(404, 'Revisão não encontrada.')
    if (Date.now() - log.reviewedAt.getTime() > 15 * 60 * 1000) {
      throw new HttpError(400, 'O prazo de 15 minutos para desfazer esta revisão terminou.')
    }
    const latest = await tx.reviewLog.findFirst({ where: { cardId: log.cardId }, orderBy: { reviewedAt: 'desc' } })
    if (!latest || latest.id !== log.id) throw new HttpError(400, 'Só é possível desfazer a revisão mais recente do cartão.')
    const restored = await tx.card.updateMany({
      where: { id: log.cardId, userId },
      data: {
        state: log.stateBefore,
        due: log.dueBefore,
        stability: log.stabilityBefore,
        difficulty: log.difficultyBefore,
        reps: log.repsBefore,
        lapses: log.lapsesBefore,
        elapsedDays: log.elapsedBefore,
        scheduledDays: log.scheduledBefore,
        learningSteps: log.stepsBefore,
        lastReview: null,
      },
    })
    if (restored.count !== 1) throw new HttpError(404, 'Cartão não encontrado.')
    const previous = await tx.reviewLog.findFirst({
      where: { cardId: log.cardId, id: { not: log.id } },
      orderBy: { reviewedAt: 'desc' },
    })
    if (previous) {
      await tx.card.update({ where: { id: log.cardId }, data: { lastReview: previous.reviewedAt } })
    }
    await tx.reviewLog.delete({ where: { id: log.id } })
  })
  return nextReview(userId, settings)
}

export function cardStateWhere(state?: string): CardState | undefined {
  if (state === 'NEW' || state === 'LEARNING' || state === 'REVIEW' || state === 'RELEARNING') return state
  return undefined
}
