import { type ButtonHTMLAttributes, type ComponentProps, type InputHTMLAttributes, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ThemeButton } from './ThemeButton'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'

const variants: Record<Variant, string> = {
  primary: 'text-white not-disabled:glass-brand hover:brightness-110 disabled:glass-field disabled:text-muted',
  secondary: 'glass-control text-ink disabled:text-muted/70',
  ghost: 'text-brand hover:bg-brand-soft disabled:text-muted/70',
  danger: 'glass-control text-red-700',
}

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-5 py-2 font-semibold transition active:scale-[0.98] disabled:cursor-not-allowed ${variants[variant]} ${className}`}
      {...props}
    />
  )
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <section className={`glass rounded-[26px] p-4 ${className}`}>{children}</section>
  )
}

export function Page({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return <main className={`page-in mx-auto w-full ${wide ? 'max-w-4xl' : 'max-w-xl'} space-y-4 px-4 py-5`}>{children}</main>
}

export function TopBar({ title, back, backState, right, wide = false }: { title: string; back?: string; backState?: unknown; right?: ReactNode; wide?: boolean }) {
  return (
    <header className="no-print glass-bar sticky top-0 z-10">
      <div className={`mx-auto flex ${wide ? 'max-w-4xl' : 'max-w-xl'} items-center gap-3 px-4 py-3`}>
        {back ? (
          <Link to={back} state={backState} className="glass-control -ml-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xl text-brand" aria-label="Back">
            {/* Drawn, not the character «←»: that one sits too low in the circle */}
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M19 12H5M11.5 5.5 5 12l6.5 6.5" />
            </svg>
          </Link>
        ) : (
          <Logo />
        )}
        <h1 className="min-w-0 flex-1 truncate text-xl leading-tight font-bold tracking-tight">
          {title || <span className="inline-block h-6 w-44 max-w-full animate-pulse rounded-lg bg-line/80 align-middle" />}
        </h1>
        <div className="glass-control -mr-1 flex items-center rounded-full">
          <ThemeButton />
          {right}
        </div>
      </div>
    </header>
  )
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: ReactNode
}) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-semibold text-ink">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted">{hint}</span>}
    </label>
  )
}

const inputClass =
  'glass-field w-full rounded-2xl px-4 py-2.5 text-base outline-none focus:ring-2 focus:ring-brand/50'

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${inputClass} ${props.className ?? ''}`} />
}

export function TextArea(props: ComponentProps<'textarea'>) {
  return <textarea {...props} className={`${inputClass} ${props.className ?? ''}`} />
}

/**
 * Shown while a page's data loads: the page's own top bar at once (when given) and grey
 * placeholder blocks where the content will come, like Facebook on a slow connection.
 * The blocks fade in after a short moment, so fast loads don't flash.
 */
export function Loading({ title, back, wide = false, inline = false }: { title?: string; back?: string; wide?: boolean; inline?: boolean }) {
  const blocks = (
    <div className="skeleton-in space-y-4" aria-busy="true" role="status">
      <span className="sr-only">Loading</span>
      <div className="h-6 w-2/3 animate-pulse rounded-lg bg-line/80" />
      <div className="h-32 animate-pulse glass rounded-[26px]" />
      <div className="h-20 animate-pulse glass rounded-[26px]" />
      {!inline && <div className="h-20 animate-pulse glass rounded-[26px]" />}
    </div>
  )
  if (inline) return blocks
  return (
    <>
      {title !== undefined && <TopBar title={title} back={back} wide={wide} />}
      <main className={`mx-auto w-full ${wide ? 'max-w-4xl' : 'max-w-xl'} px-4 py-5`}>{blocks}</main>
    </>
  )
}

export function ErrorBox({ children }: { children: ReactNode }) {
  if (!children) return null
  return <p className="rounded-xl bg-red-50 p-3 text-sm text-red-800 ring-1 ring-red-200">{children}</p>
}

export function Notice({ children }: { children: ReactNode }) {
  return <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">{children}</p>
}

export function Badge({ children, tone = 'stone' }: { children: ReactNode; tone?: 'stone' | 'green' | 'amber' | 'blue' }) {
  const tones = {
    stone: 'bg-cream text-ink',
    green: 'bg-green-100 text-green-800',
    amber: 'bg-amber-100 text-amber-900',
    blue: 'bg-sky-100 text-sky-900',
  }
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${tones[tone]}`}>{children}</span>
}

export function Logo({ size = 34 }: { size?: number }) {
  return (
    <img
      src="/logo.svg"
      alt=""
      width={size}
      height={size}
      className="rounded-[9px] shadow-[0_4px_14px_rgb(15_76_92/0.32)]"
    />
  )
}

/** Logo tile + PROPACK, as in the other apps. */
export function Brand() {
  return (
    <Link to="/" className="flex items-center gap-2.5">
      <Logo />
      <span className="font-display text-[28px] leading-none tracking-wide uppercase">
        <span className="text-brand/40">Pro</span>Pack
      </span>
    </Link>
  )
}

/** A large page title */
export function Title({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <h1 className={`text-[32px] leading-[1.1] font-bold tracking-tight ${className}`}>{children}</h1>
}
