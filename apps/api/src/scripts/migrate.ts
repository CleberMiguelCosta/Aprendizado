import { env } from '../env'
import { ensureDatabase } from '../lib/embedded'
import { runPrisma } from '../lib/prismaCli'

async function main() {
  if (env.embeddedPostgres) await ensureDatabase()
  runPrisma(['migrate', 'deploy'])
  runPrisma(['generate'])
  console.log('Migrações aplicadas.')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
