import crypto from 'crypto'
import type { CookieOptions, NextFunction, Request, RequestHandler, Response } from 'express'
import type { UserSettings } from '@prisma/client'
import { env } from '../env'
import { HttpError } from './errors'
import { db } from './prisma'

function cookieOptions(): CookieOptions {
  const forced = env.cookieSameSite
  const crossSite = forced === 'none' || (forced === '' && env.nodeEnv === 'production' && Boolean(env.clientOrigin) && !env.clientOrigin.includes('localhost'))
  const sameSite = forced === 'lax' || forced === 'strict' ? forced : crossSite ? 'none' : 'lax'
  return {
    httpOnly: true,
    sameSite,
    secure: env.nodeEnv === 'production' || sameSite === 'none',
    maxAge: env.sessionDays * 24 * 60 * 60 * 1000,
    path: '/',
  }
}

export function setSessionCookie(res: Response, token: string) {
  res.cookie('sid', token, cookieOptions())
}

export function clearSessionCookie(res: Response) {
  const options = cookieOptions()
  res.clearCookie('sid', { path: options.path, sameSite: options.sameSite, secure: options.secure })
}

export async function createSession(userId: string, userAgent: string) {
  const token = crypto.randomBytes(32).toString('base64url')
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex')
  await db().session.create({
    data: {
      userId,
      tokenHash,
      userAgent: userAgent.slice(0, 240),
      expiresAt: new Date(Date.now() + env.sessionDays * 24 * 60 * 60 * 1000),
    },
  })
  return token
}

export const requireAuth: RequestHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const token = req.cookies?.sid
    if (!token || typeof token !== 'string') throw new HttpError(401, 'Sessão expirada. Entre novamente.')
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex')
    const session = await db().session.findUnique({
      where: { tokenHash },
      include: { user: { include: { settings: true } } },
    })
    if (!session || session.expiresAt.getTime() < Date.now()) {
      if (session) await db().session.delete({ where: { id: session.id } }).catch(() => undefined)
      throw new HttpError(401, 'Sessão expirada. Entre novamente.')
    }
    if (session.expiresAt.getTime() - Date.now() < 7 * 24 * 60 * 60 * 1000) {
      await db().session.update({
        where: { id: session.id },
        data: { expiresAt: new Date(Date.now() + env.sessionDays * 24 * 60 * 60 * 1000) },
      })
      setSessionCookie(res, token)
    }
    const settings =
      session.user.settings ??
      (await db().userSettings.create({
        data: { userId: session.user.id },
      }))
    req.user = { id: session.user.id, email: session.user.email, name: session.user.name }
    req.settings = settings
    next()
  } catch (error) {
    next(error)
  }
}

export function currentUser(req: Request) {
  if (!req.user || !req.settings) throw new HttpError(401, 'Sessão expirada. Entre novamente.')
  return { user: req.user, settings: req.settings as UserSettings }
}
