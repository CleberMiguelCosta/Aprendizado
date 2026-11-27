import { PrismaClient } from '@prisma/client'

let client: PrismaClient | null = null

/** Cliente Prisma da API. Sempre use esta função depois de ensureDatabase(). */
export function db(): PrismaClient {
  if (!client) client = new PrismaClient()
  return client
}
