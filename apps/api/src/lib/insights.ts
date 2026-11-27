import { Prisma } from '@prisma/client'
import { db } from './prisma'
import { reviewCounts } from './review'
import { dayKey, previousDay, shiftDay, zonedDayRange } from './time'
import { excerpt } from './text'

type Limits = {
  timezone: string
  dailyNewCardLimit: number
  dailyReviewLimit: number
  requestRetention: number
  maximumInterval: number
}

export async function addStudyTime(userId: string, seconds: number, timezone: string) {
  const requested = Math.max(0, Math.min(120, Math.round(seconds)))
  const settings = await db().userSettings.findUnique({ where: { userId } })
  const now = new Date()
  let credited = requested
  if (settings?.lastStudyPing) {
    const gap = (now.getTime() - settings.lastStudyPing.getTime()) / 1000
    credited = Math.max(0, Math.min(requested, Math.floor(gap) + 2, 120))
  }
  const day = dayKey(now, timezone)
  const existing = await db().studyTime.findUnique({ where: { userId_day: { userId, day } } })
  const next = Math.min(16 * 3600, (existing?.seconds ?? 0) + credited)
  await db().$transaction([
    db().userSettings.update({ where: { userId }, data: { lastStudyPing: now } }),
    db().studyTime.upsert({
      where: { userId_day: { userId, day } },
      create: { userId, day, seconds: next },
      update: { seconds: next },
    }),
  ])
  return { day, seconds: next }
}

async function studiedDays(userId: string, timezone: string) {
  const [times, reviewDays] = await Promise.all([
    db().studyTime.findMany({ where: { userId, seconds: { gte: 30 } }, select: { day: true } }),
    db().$queryRaw<Array<{ day: string }>>(
      Prisma.sql`SELECT DISTINCT to_char("reviewedAt" AT TIME ZONE ${timezone}, 'YYYY-MM-DD') AS day FROM "ReviewLog" WHERE "userId" = ${userId}`,
    ),
  ])
  return new Set([...times.map((item) => item.day), ...reviewDays.map((item) => item.day)])
}

export async function streakEndingToday(userId: string, timezone: string) {
  const days = await studiedDays(userId, timezone)
  let cursor = dayKey(new Date(), timezone)
  if (!days.has(cursor)) cursor = previousDay(cursor)
  let streak = 0
  while (days.has(cursor)) {
    streak += 1
    cursor = previousDay(cursor)
  }
  return streak
}

export async function dashboard(userId: string, settings: Limits) {
  const now = new Date()
  const today = dayKey(now, settings.timezone)
  const startChart = zonedDayRange(shiftDay(today, -13), settings.timezone).start
  const [notes, files, cards, categories, memorized, counts, studyToday, studyTotal, logs, recentNotes, recentFiles, recentCards] =
    await Promise.all([
      db().note.count({ where: { userId, archived: false } }),
      db().studyFile.count({ where: { userId, kind: 'library' } }),
      db().card.count({ where: { userId } }),
      db().category.count({ where: { userId, archived: false } }),
      db().card.count({ where: { userId, suspended: false, state: 'REVIEW' } }),
      reviewCounts(userId, settings),
      db().studyTime.findUnique({ where: { userId_day: { userId, day: today } } }),
      db().studyTime.aggregate({ where: { userId }, _sum: { seconds: true } }),
      db().reviewLog.findMany({
        where: { userId, reviewedAt: { gte: startChart } },
        select: { reviewedAt: true, rating: true },
      }),
      db().note.findMany({
        where: { userId, archived: false },
        orderBy: { lastAccessedAt: 'desc' },
        take: 6,
        select: { id: true, title: true, lastAccessedAt: true },
      }),
      db().studyFile.findMany({
        where: { userId, kind: 'library' },
        orderBy: { lastAccessedAt: 'desc' },
        take: 6,
        select: { id: true, originalName: true, mimeType: true, lastAccessedAt: true },
      }),
      db().card.findMany({
        where: { userId },
        orderBy: { lastAccessedAt: 'desc' },
        take: 4,
        select: { id: true, front: true, lastAccessedAt: true },
      }),
    ])
  const byDay = new Map<string, { reviews: number; remembered: number }>()
  for (let offset = 13; offset >= 0; offset -= 1) byDay.set(shiftDay(today, -offset), { reviews: 0, remembered: 0 })
  for (const log of logs) {
    const key = dayKey(log.reviewedAt, settings.timezone)
    const bucket = byDay.get(key)
    if (!bucket) continue
    bucket.reviews += 1
    if (log.rating > 1) bucket.remembered += 1
  }
  const recent = [
    ...recentNotes.map((item) => ({ type: 'note' as const, id: item.id, title: item.title, at: item.lastAccessedAt.toISOString() })),
    ...recentFiles.map((item) => ({
      type: item.mimeType.startsWith('audio/') ? ('audio' as const) : ('file' as const),
      id: item.id,
      title: item.originalName,
      at: item.lastAccessedAt.toISOString(),
    })),
    ...recentCards.map((item) => ({ type: 'card' as const, id: item.id, title: excerpt(item.front, 80), at: item.lastAccessedAt.toISOString() })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 6)
  return {
    counts: { notes, files, cards, categories },
    pendingReviews: counts.pending,
    pendingBreakdown: { learning: counts.learning, review: counts.review, newCards: counts.newCards },
    memorized,
    streak: await streakEndingToday(userId, settings.timezone),
    studySecondsToday: studyToday?.seconds ?? 0,
    studySecondsTotal: studyTotal._sum.seconds ?? 0,
    retention: [...byDay.entries()].map(([day, bucket]) => ({
      day,
      reviews: bucket.reviews,
      rate: bucket.reviews ? bucket.remembered / bucket.reviews : null,
    })),
    recent,
  }
}
