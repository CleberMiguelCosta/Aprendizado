import path from 'path'
import sanitizeHtml from 'sanitize-html'

export async function extractDocument(name: string, mime: string, buffer: Buffer) {
  const ext = path.extname(name).toLowerCase()
  if (ext === '.txt' || ext === '.md' || mime.startsWith('text/')) {
    return { text: buffer.toString('utf8').slice(0, 200_000), html: '' }
  }
  if (ext === '.docx' || mime.includes('wordprocessingml')) {
    const mammoth = await import('mammoth')
    const raw = await mammoth.extractRawText({ buffer })
    const html = await mammoth.convertToHtml({ buffer })
    return {
      text: raw.value.slice(0, 200_000),
      html: sanitizeHtml(html.value, {
        allowedTags: sanitizeHtml.defaults.allowedTags.concat(['h1', 'h2', 'h3', 'img']),
        allowedAttributes: { a: ['href'], img: ['src', 'alt'] },
      }),
    }
  }
  if (ext === '.pdf' || mime === 'application/pdf') {
    try {
      const unpdf = await import('unpdf')
      const result = await unpdf.extractText(new Uint8Array(buffer), { mergePages: true })
      const value = Array.isArray(result.text) ? result.text.join('\n') : String(result.text || '')
      return { text: value.slice(0, 200_000), html: '' }
    } catch (error) {
      console.error('Falha ao extrair texto do PDF.', error)
      return { text: '', html: '' }
    }
  }
  return { text: '', html: '' }
}
