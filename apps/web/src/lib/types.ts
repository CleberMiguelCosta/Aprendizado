export type User = { id: string; email: string; name: string }
export type Settings = {
  theme: 'system' | 'light' | 'dark'
  dailyNewCardLimit: number
  dailyReviewLimit: number
  requestRetention: number
  maximumInterval: number
  timezone: string
}
export type Me = { user: User; settings: Settings }
export type CategoryRef = { id: string; name: string; color: string }
export type Category = {
  id: string
  parentId: string | null
  name: string
  description: string
  icon: string
  color: string
  pinned: boolean
  archived: boolean
  sortOrder: number
  counts?: { notes: number; files: number; cards: number }
  children?: Category[]
}
export type NoteSummary = {
  id: string
  title: string
  excerpt: string
  pinned: boolean
  version: number
  updatedAt: string
  createdAt: string
  tags: string[]
  categories: CategoryRef[]
}
export type NoteDetail = NoteSummary & {
  content: Record<string, unknown>
  contentText: string
  comments: Array<{ id: string; body: string; createdAt: string }>
  links: Array<{ id: string; title: string }>
  backlinks: Array<{ id: string; title: string }>
}
export type StudyFile = {
  id: string
  name: string
  mimeType: string
  size: number
  kind: string
  description: string
  pinned: boolean
  audio: boolean
  createdAt: string
  updatedAt: string
  tags: string[]
  categories: CategoryRef[]
  annotation?: string
  contentText?: string
  transcript?: { status: string; text: string; error: string; provider: string; updatedAt: string } | null
  markers?: Array<{ id: string; timeSec: number; label: string; note: string; pinned: boolean }>
  progress?: { positionSec: number; durationSec: number } | null
}
export type CardItem = {
  id: string
  front: string
  back: string
  state: 'NEW' | 'LEARNING' | 'REVIEW' | 'RELEARNING'
  due: string
  stability: number
  difficulty: number
  reps: number
  lapses: number
  suspended: boolean
  pinned: boolean
  imageUrl: string | null
  audioUrl: string | null
  imageFileId: string | null
  audioFileId: string | null
  sourceNoteId: string | null
  sourceFileId: string | null
  updatedAt: string
  tags: string[]
  categories: CategoryRef[]
  reviews?: Array<{ id: string; rating: number; reviewedAt: string; stateAfter: string }>
}
export type ReviewPayload = {
  done: boolean
  nextDue?: string | null
  undoId?: string
  counts: { learning: number; review: number; newCards: number; pending: number }
  card?: CardItem
  previews?: Record<'again' | 'hard' | 'good' | 'easy', { due: string; label: string }>
}

export const ICONS = ['folder', 'code', 'database', 'languages', 'brain', 'book', 'flask', 'globe', 'music', 'star', 'layers', 'pen'] as const

export function formatWhen(iso: string) {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))
}

export function formatDay(day: string) {
  const [year, month, date] = day.split('-').map(Number)
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' }).format(new Date(year, month - 1, date))
}

export function formatDuration(seconds: number) {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  if (hours > 0) return `${hours} h ${minutes} min`
  if (minutes > 0) return `${minutes} min`
  return `${seconds} s`
}

export function formatBytes(size: number) {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

export function clock(seconds: number) {
  const rounded = Math.max(0, Math.floor(seconds))
  const minutes = Math.floor(rounded / 60)
  return `${String(minutes).padStart(2, '0')}:${String(rounded % 60).padStart(2, '0')}`
}

export const STATE_LABEL: Record<CardItem['state'], string> = {
  NEW: 'Novo',
  LEARNING: 'Aprendendo',
  REVIEW: 'Revisão',
  RELEARNING: 'Reaprendendo',
}
