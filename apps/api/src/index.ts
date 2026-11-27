import { env } from './env'
import { ensureDatabase } from './lib/embedded'
import { runPrisma } from './lib/prismaCli'
import { s3Configured } from './lib/storage'
import { createApp } from './app'
import { db } from './lib/prisma'

async function main() {
  await ensureDatabase()
  console.log('Aplicando migrações…')
  runPrisma(['migrate', 'deploy'])
  await db().transcript.updateMany({
    where: { status: 'PROCESSING' },
    data: { status: 'FAILED', error: 'O processamento foi interrompido. Peça a transcrição novamente.' },
  })
  const app = createApp()
  app.listen(env.port, () => {
    console.log(`API em http://127.0.0.1:${env.port}`)
    console.log(`Armazenamento: ${s3Configured() ? 'S3' : 'local'}`)
    console.log(`IA e transcrição: ${env.openai.apiKey ? 'configuradas' : 'aguardando OPENAI_API_KEY'}`)
    console.log(`Banco: ${env.embeddedPostgres ? 'PostgreSQL embutido' : 'DATABASE_URL'}`)
  })
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
