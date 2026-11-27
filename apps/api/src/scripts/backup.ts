import { execFileSync } from 'child_process'
import fs from 'fs'
import path from 'path'
import { absFromRepo, env, repoRoot } from '../env'
import { ensureDatabase } from '../lib/embedded'
import { db } from '../lib/prisma'

async function main() {
  if (env.embeddedPostgres) await ensureDatabase()
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const dir = path.join(repoRoot(), 'backups', stamp)
  fs.mkdirSync(dir, { recursive: true })
  const data = {
    createdAt: new Date().toISOString(),
    warning: 'Este backup contém hashes de senha. Guarde-o em local privado.',
    users: await db().user.findMany(),
    settings: await db().userSettings.findMany(),
    sessions: await db().session.findMany(),
    categories: await db().category.findMany(),
    tags: await db().tag.findMany(),
    notes: await db().note.findMany(),
    noteRevisions: await db().noteRevision.findMany(),
    noteCategories: await db().noteCategory.findMany(),
    noteTags: await db().noteTag.findMany(),
    noteLinks: await db().noteLink.findMany(),
    noteComments: await db().noteComment.findMany(),
    files: await db().studyFile.findMany(),
    fileCategories: await db().fileCategory.findMany(),
    fileTags: await db().fileTag.findMany(),
    transcripts: await db().transcript.findMany(),
    markers: await db().audioMarker.findMany(),
    progress: await db().audioProgress.findMany(),
    cards: await db().card.findMany(),
    cardCategories: await db().cardCategory.findMany(),
    cardTags: await db().cardTag.findMany(),
    reviews: await db().reviewLog.findMany(),
    snippets: await db().snippetPin.findMany(),
    studyTimes: await db().studyTime.findMany(),
    activities: await db().activityLog.findMany(),
  }
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify(data))
  const uploads = absFromRepo(env.uploadDir)
  if (fs.existsSync(uploads) && !env.s3.bucket) {
    fs.cpSync(uploads, path.join(dir, 'uploads'), { recursive: true })
  }
  try {
    execFileSync('pg_dump', [process.env.DATABASE_URL || '', '-f', path.join(dir, 'database.sql')], { stdio: 'inherit' })
    console.log('pg_dump gravou database.sql.')
  } catch {
    console.log('pg_dump não está disponível. O backup JSON e a cópia local dos arquivos foram gravados.')
  }
  console.log(`Backup em ${dir}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
