import { createContext, useContext, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'

const ToastContext = createContext<(message: string) => void>(() => undefined)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null)
  return (
    <ToastContext.Provider
      value={(next) => {
        setMessage(next)
        window.setTimeout(() => setMessage(null), 3400)
      }}
    >
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4" aria-live="polite">
        {message ? <div className="pointer-events-auto rounded-full bg-ink px-4 py-2 text-sm text-bg shadow-card">{message}</div> : null}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  return useContext(ToastContext)
}

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'soft' | 'danger' }) {
  const styles = {
    primary: 'bg-accentStrong text-white hover:opacity-90',
    ghost: 'hover:bg-black/5 dark:hover:bg-white/10',
    soft: 'bg-accentSoft text-accent',
    danger: 'bg-[#9d332c] text-white',
  }
  return (
    <button
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50 ${styles[variant]} ${className}`}
      {...props}
    />
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5 text-sm">
      <span className="font-semibold">{label}</span>
      {children}
    </label>
  )
}

export const inputClass =
  'w-full rounded-xl border border-line bg-elevated px-3 py-2 text-ink outline-none focus:border-accent'

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-3xl border border-dashed border-line px-6 py-12 text-center">
      <h2 className="font-serif text-2xl">{title}</h2>
      {children ? <div className="mt-2 text-muted">{children}</div> : null}
    </div>
  )
}

export function Spinner() {
  return <div className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-accent" role="status" aria-label="Carregando" />
}

export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-3xl border border-line bg-elevated p-5 shadow-card ${className}`}>{children}</section>
}

export function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 p-4 sm:items-center" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[90vh] w-full max-w-lg overflow-auto rounded-3xl bg-elevated p-5 shadow-card"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-serif text-2xl">{title}</h2>
          <Button variant="ghost" onClick={onClose} aria-label="Fechar">Fechar</Button>
        </div>
        {children}
      </div>
    </div>
  )
}
