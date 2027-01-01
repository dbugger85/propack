export interface Env {
  DB: D1Database
  AUTH_SECRET: string
  MAIL_FROM: string
  RESEND_API_KEY?: string
  /** The one address the app answers on. Every old deployment keeps an address of its own, and must not */
  HOST?: string
  /** Who may start a family: addresses with commas between. «SIGNUP = open» lets anyone in */
  ALLOWED_EMAILS?: string
  SIGNUP?: string
  /** "1" only on the laptop (.dev.vars) */
  DEV?: string
}

/** An error the app understands: short code, translated in src/lib/errors.ts */
export class ApiError extends Error {
  status: number
  code: string
  constructor(status: number, code: string) {
    super(code)
    this.status = status
    this.code = code
  }
}

export const bad = (code = 'BAD_REQUEST') => new ApiError(400, code)
export const notFound = () => new ApiError(404, 'NOT_FOUND')

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  })
}

export const isDev = (env: Env) => env.DEV === '1' && !env.RESEND_API_KEY
