import { db } from './prisma'

export async function logActivity(
  userId: string,
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
) {
  await db().activityLog.create({
    data: { userId, action, entityType, entityId, summary: summary.slice(0, 240) },
  })
}
