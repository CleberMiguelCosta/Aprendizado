import type { RequestHandler } from 'express'
import { z } from 'zod'
import { HttpError } from './errors'
import { ICONS } from './text'
import { isValidTimeZone } from './time'

export const wrap = (fn: RequestHandler): RequestHandler => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next)
}

export function parseBody<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data)
  if (!result.success) {
    throw new HttpError(400, result.error.issues[0]?.message || 'Dados inválidos.')
  }
  return result.data
}

export const idList = z.array(z.string().min(1).max(80)).max(40)

export const tagList = z.array(z.string().trim().min(1).max(40)).max(20)

export const iconSchema = z.string().refine((value) => (ICONS as readonly string[]).includes(value), 'Ícone inválido.')

export const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use uma cor no formato #RRGGBB.')

export const timezoneSchema = z.string().refine(isValidTimeZone, 'Fuso horário inválido.')

export const tiptapSchema = z.custom<Record<string, unknown>>((value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const size = Buffer.byteLength(JSON.stringify(value), 'utf8')
  return size <= 500_000
}, 'O conteúdo da nota excede o limite ou está em formato inválido.')
