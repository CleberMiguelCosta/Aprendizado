declare module 'embedded-postgres' {
  export default class EmbeddedPostgres {
    constructor(options?: {
      databaseDir?: string
      user?: string
      password?: string
      port?: number
      persistent?: boolean
      initdbFlags?: string[]
      onLog?: (message: string) => void
      onError?: (message: unknown) => void
    })
    initialise(): Promise<void>
    start(): Promise<void>
    stop(): Promise<void>
    createDatabase(name: string): Promise<void>
  }
}

declare module 'unpdf' {
  export function extractText(
    data: Uint8Array,
    options?: { mergePages?: boolean },
  ): Promise<{ totalPages: number; text: string | string[] }>
}
