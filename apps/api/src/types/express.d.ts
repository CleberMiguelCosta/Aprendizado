import type { UserSettings } from '@prisma/client'

declare global {
  namespace Express {
    interface Request {
      user?: { id: string; email: string; name: string }
      settings?: UserSettings
    }
  }
}

export {}
