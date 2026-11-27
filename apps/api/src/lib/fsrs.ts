import { createEmptyCard, fsrs, generatorParameters, Rating, State, type Card as FsrsCard } from 'ts-fsrs'
import type { CardState } from '@prisma/client'

export type MemoryCard = {
  due: Date
  stability: number
  difficulty: number
  elapsedDays: number
  scheduledDays: number
  learningSteps: number
  reps: number
  lapses: number
  state: CardState
  lastReview: Date | null
}

export type SchedulerSettings = {
  requestRetention: number
  maximumInterval: number
}

const toState: Record<CardState, State> = {
  NEW: State.New,
  LEARNING: State.Learning,
  REVIEW: State.Review,
  RELEARNING: State.Relearning,
}

const fromState: Record<number, CardState> = {
  [State.New]: 'NEW',
  [State.Learning]: 'LEARNING',
  [State.Review]: 'REVIEW',
  [State.Relearning]: 'RELEARNING',
}

export function blankCard(now = new Date()): MemoryCard {
  return fromFsrs(createEmptyCard(now), now)
}

function toFsrs(card: MemoryCard): FsrsCard {
  return {
    due: card.due,
    stability: card.stability,
    difficulty: card.difficulty,
    scheduled_days: card.scheduledDays,
    learning_steps: card.learningSteps,
    reps: card.reps,
    lapses: card.lapses,
    state: toState[card.state],
    last_review: card.lastReview ?? undefined,
  }
}

function fromFsrs(card: FsrsCard, now = new Date()): MemoryCard {
  const state = fromState[card.state]
  if (!state) throw new Error('Estado de revisão desconhecido.')
  const lastReview = card.last_review ? new Date(card.last_review) : null
  const elapsedDays = lastReview ? Math.max(0, Math.round((now.getTime() - lastReview.getTime()) / 86_400_000)) : 0
  return {
    due: new Date(card.due),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsedDays,
    scheduledDays: Math.round(card.scheduled_days),
    learningSteps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    state,
    lastReview,
  }
}

function scheduler(settings: SchedulerSettings, fuzz: boolean) {
  return fsrs(
    generatorParameters({
      request_retention: settings.requestRetention,
      maximum_interval: settings.maximumInterval,
      enable_fuzz: fuzz,
      enable_short_term: true,
    }),
  )
}

function readScheduled(result: unknown, rating: Rating): FsrsCard {
  const entry = result instanceof Map ? result.get(rating) : (result as Record<number, { card: FsrsCard }>)[rating]
  if (!entry?.card) throw new Error('O agendador não retornou este intervalo.')
  return entry.card
}

export function schedule(
  card: MemoryCard,
  rating: 1 | 2 | 3 | 4,
  now: Date,
  settings: SchedulerSettings,
  fuzz = true,
) {
  const result = scheduler(settings, fuzz).repeat(toFsrs(card), now)
  return fromFsrs(readScheduled(result, rating as Rating), now)
}

export function previewIntervals(card: MemoryCard, now: Date, settings: SchedulerSettings) {
  const result = scheduler(settings, true).repeat(toFsrs(card), now)
  const ratings = [
    ['again', Rating.Again],
    ['hard', Rating.Hard],
    ['good', Rating.Good],
    ['easy', Rating.Easy],
  ] as const
  return Object.fromEntries(
    ratings.map(([key, rating]) => {
      const next = fromFsrs(readScheduled(result, rating), now)
      return [key, { due: next.due.toISOString(), label: formatInterval(now, next.due) }]
    }),
  ) as Record<'again' | 'hard' | 'good' | 'easy', { due: string; label: string }>
}

export function formatInterval(from: Date, to: Date) {
  const minutes = Math.max(1, Math.round((to.getTime() - from.getTime()) / 60000))
  if (minutes < 60) return minutes === 1 ? '1 min' : `${minutes} min`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return hours === 1 ? '1 h' : `${hours} h`
  const days = Math.round(hours / 24)
  if (days < 30) return days === 1 ? '1 dia' : `${days} dias`
  const months = Math.round(days / 30)
  if (months < 12) return months === 1 ? '1 mês' : `${months} meses`
  const years = Math.round(days / 365)
  return years === 1 ? '1 ano' : `${years} anos`
}
