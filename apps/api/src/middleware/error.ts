import type { NextFunction, Request, Response } from 'express'
import multer from 'multer'
import { ZodError } from 'zod'
import { HttpError } from '../lib/errors'

export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (error instanceof ZodError) {
    res.status(400).json({ message: error.issues[0]?.message || 'Dados inválidos.' })
    return
  }
  if (error instanceof HttpError) {
    res.status(error.status).json({ message: error.message, ...(error.details ?? {}) })
    return
  }
  if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
    res.status(413).json({ message: 'O arquivo excede o tamanho permitido.' })
    return
  }
  if (error instanceof SyntaxError && 'body' in (error as object)) {
    res.status(400).json({ message: 'O corpo da requisição não é um JSON válido.' })
    return
  }
  console.error(error)
  res.status(500).json({ message: 'Erro interno. Tente novamente.' })
}
