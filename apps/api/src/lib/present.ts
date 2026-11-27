import type { Request, Response } from 'express'
import type { Category, Note, ReviewLog, StudyFile, Tag } from '@prisma/client'
import { excerpt } from './text'

type TagLink = { tag: Pick<Tag, 'name'> }
type CategoryLink = { category: Pick<Category, 'id' | 'name' | 'color'> }

export function presentUser(user: { id: string; email: string; name: string }) {
  return { id: user.id, email: user.email, name: user.name }
}

export function presentSettings(settings: {
  theme: string
  dailyNewCardLimit: number
  dailyReviewLimit: number
  requestRetention: number
  maximumInterval: number
  timezone: string
}) {
  return {
    theme: settings.theme,
    dailyNewCardLimit: settings.dailyNewCardLimit,
    dailyReviewLimit: settings.dailyReviewLimit,
    requestRetention: settings.requestRetention,
    maximumInterval: settings.maximumInterval,
    timezone: settings.timezone,
  }
}

export function presentCategory(
  category: Category & { _count?: { notes: number; files: number; cards: number } },
) {
  return {
    id: category.id,
    parentId: category.parentId,
    name: category.name,
    description: category.description,
    icon: category.icon,
    color: category.color,
    pinned: category.pinned,
    archived: category.archived,
    sortOrder: category.sortOrder,
    createdAt: category.createdAt.toISOString(),
    updatedAt: category.updatedAt.toISOString(),
    lastAccessedAt: category.lastAccessedAt.toISOString(),
    counts: category._count
      ? { notes: category._count.notes, files: category._count.files, cards: category._count.cards }
      : undefined,
  }
}

export function presentNoteSummary(note: Note & { tags?: TagLink[]; categories?: CategoryLink[] }) {
  return {
    id: note.id,
    title: note.title,
    excerpt: excerpt(note.contentText),
    pinned: note.pinned,
    archived: note.archived,
    version: note.version,
    createdAt: note.createdAt.toISOString(),
    updatedAt: note.updatedAt.toISOString(),
    lastAccessedAt: note.lastAccessedAt.toISOString(),
    tags: note.tags?.map((item) => item.tag.name) ?? [],
    categories: note.categories?.map((item) => item.category) ?? [],
  }
}

export function presentFileSummary(file: StudyFile & { tags?: TagLink[]; categories?: CategoryLink[] }) {
  return {
    id: file.id,
    name: file.originalName,
    mimeType: file.mimeType,
    size: file.size,
    kind: file.kind,
    description: file.description,
    pinned: file.pinned,
    audio: file.mimeType.startsWith('audio/'),
    createdAt: file.createdAt.toISOString(),
    updatedAt: file.updatedAt.toISOString(),
    lastAccessedAt: file.lastAccessedAt.toISOString(),
    tags: file.tags?.map((item) => item.tag.name) ?? [],
    categories: file.categories?.map((item) => item.category) ?? [],
  }
}

export function presentReview(log: ReviewLog) {
  return {
    id: log.id,
    rating: log.rating,
    stateBefore: log.stateBefore,
    stateAfter: log.stateAfter,
    dueAfter: log.dueAfter.toISOString(),
    durationMs: log.durationMs,
    reviewedAt: log.reviewedAt.toISOString(),
  }
}

export function sendFile(res: Response, req: Request, file: StudyFile, opened: { stream: NodeJS.ReadableStream; start: number; end: number; size: number }, download: boolean) {
  const inline = !download && (file.mimeType.startsWith('audio/') || file.mimeType.startsWith('image/') || file.mimeType === 'application/pdf' || file.mimeType.startsWith('text/'))
  res.status(req.headers.range ? 206 : 200)
  res.setHeader('Accept-Ranges', 'bytes')
  res.setHeader('Content-Type', file.mimeType)
  res.setHeader('Content-Length', String(opened.end - opened.start + 1))
  res.setHeader('Cache-Control', 'private, max-age=0')
  if (req.headers.range) res.setHeader('Content-Range', `bytes ${opened.start}-${opened.end}/${opened.size}`)
  res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.originalName)}`)
  opened.stream.pipe(res)
}
