import { Router } from 'express'
import { z } from 'zod'
import { currentUser, requireAuth } from '../lib/auth'
import { parseBody, wrap } from '../lib/http'
import { addStudyTime } from '../lib/insights'
import { nextReview, rateCard, undoReview } from '../lib/review'

const router = Router()
router.use(requireAuth)

router.get(
  '/next',
  wrap(async (req, res) => {
    const { user, settings } = currentUser(req)
    res.json(await nextReview(user.id, settings))
  }),
)

router.post(
  '/rate',
  wrap(async (req, res) => {
    const { user, settings } = currentUser(req)
    const body = parseBody(
      z.object({
        cardId: z.string().min(1),
        rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
        updatedAt: z.string().min(1),
        durationMs: z.number().int().min(0).max(30 * 60 * 1000).optional(),
      }),
      req.body,
    )
    const result = await rateCard(user.id, body.cardId, body.rating, body.updatedAt, body.durationMs ?? 0, settings)
    if (body.durationMs) await addStudyTime(user.id, Math.round(body.durationMs / 1000), settings.timezone)
    res.json(result)
  }),
)

router.post(
  '/undo',
  wrap(async (req, res) => {
    const { user, settings } = currentUser(req)
    const body = parseBody(z.object({ logId: z.string().min(1) }), req.body)
    res.json(await undoReview(user.id, body.logId, settings))
  }),
)

export default router
