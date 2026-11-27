import fs from 'fs'
import path from 'path'
import { env } from '../env'
import { ensureDatabase } from '../lib/embedded'
import { db } from '../lib/prisma'

const dateFields = new Set([
  'createdAt',
  'updatedAt',
  'expiresAt',
  'due',
  'lastReview',
  'reviewedAt',
  'dueBefore',
  'dueAfter',
  'lastStudyPing',
  'lastAccessedAt',
])

function revive(rows: Array<Record<string, unknown>>) {
  return rows.map((row) => {
    const copy: Record<string, unknown> = { ...row }
    for (const [key, value] of Object.entries(copy)) {
      if (dateFields.has(key) && typeof value === 'string') copy[key] = new Date(value)
    }
    return copy
  })
}

async function main() {
  const file = process.argv[2]
  if (!file || !process.argv.includes('--confirm')) {
    console.error('Uso: npm run restore -w @aprendizado/api -- caminho/data.json --confirm')
    console.error('A restauração substitui os dados atuais do banco.')
    process.exit(1)
  }
  if (env.embeddedPostgres) await ensureDatabase()
  const raw = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'))
  const prisma = db()
  await prisma.$transaction(async (tx) => {
    await tx.reviewLog.deleteMany()
    await tx.cardTag.deleteMany()
    await tx.cardCategory.deleteMany()
    await tx.card.deleteMany()
    await tx.audioMarker.deleteMany()
    await tx.audioProgress.deleteMany()
    await tx.transcript.deleteMany()
    await tx.fileTag.deleteMany()
    await tx.fileCategory.deleteMany()
    await tx.studyFile.deleteMany()
    await tx.noteComment.deleteMany()
    await tx.noteLink.deleteMany()
    await tx.noteTag.deleteMany()
    await tx.noteCategory.deleteMany()
    await tx.noteRevision.deleteMany()
    await tx.note.deleteMany()
    await tx.tag.deleteMany()
    await tx.snippetPin.deleteMany()
    await tx.studyTime.deleteMany()
    await tx.activityLog.deleteMany()
    await tx.category.updateMany({ data: { parentId: null } })
    await tx.category.deleteMany()
    await tx.session.deleteMany()
    await tx.userSettings.deleteMany()
    await tx.user.deleteMany()

    const insert = async (name: keyof typeof tx, rows: Array<Record<string, unknown>>) => {
      if (!rows?.length) return
      const delegate = tx[name] as unknown as { createMany: (args: { data: unknown[] }) => Promise<unknown> }
      await delegate.createMany({ data: revive(rows) })
    }
    await insert('user', raw.users)
    await insert('userSettings', raw.settings)
    await insert('session', raw.sessions)
    await insert('category', (raw.categories || []).map((item: { parentId?: string }) => ({ ...item, parentId: null })))
    for (const category of raw.categories || []) {
      if (category.parentId) await tx.category.update({ where: { id: category.id }, data: { parentId: category.parentId } })
    }
    await insert('tag', raw.tags)
    await insert('note', raw.notes)
    await insert('noteRevision', raw.noteRevisions)
    await insert('noteCategory', raw.noteCategories)
    await insert('noteTag', raw.noteTags)
    await insert('noteLink', raw.noteLinks)
    await insert('noteComment', raw.noteComments)
    await insert('studyFile', raw.files)
    await insert('fileCategory', raw.fileCategories)
    await insert('fileTag', raw.fileTags)
    await insert('transcript', raw.transcripts)
    await insert('audioMarker', raw.markers)
    await insert('audioProgress', raw.progress)
    await insert('card', raw.cards)
    await insert('cardCategory', raw.cardCategories)
    await insert('cardTag', raw.cardTags)
    await insert('reviewLog', raw.reviews)
    await insert('snippetPin', raw.snippets)
    await insert('studyTime', raw.studyTimes)
    await insert('activityLog', raw.activities)
  }, { timeout: 120_000 })
  console.log('Restauração concluída. Os arquivos binários precisam estar de volta na pasta de uploads.')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
