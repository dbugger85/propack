import { ApiError, isDev, type Env } from './http.ts'

/** The code only, no link: mail filters open links to check them, which would use the login up */
export async function sendCode(env: Env, to: string, code: string): Promise<void> {
  if (isDev(env)) {
    console.log(`Login code (development, no email sent): ${code}`)
    return
  }
  if (!env.RESEND_API_KEY) throw new Error('RESEND_API_KEY is missing')
  const html = `<div style="font:16px/1.5 system-ui,sans-serif;color:#121a26;max-width:28rem">
<p>Your code for ProPack:</p>
<p style="font-size:34px;font-weight:700;letter-spacing:8px;margin:16px 0">${code}</p>
<p>The code works for 10 minutes. If you did not ask for it, ignore this email</p></div>`
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.MAIL_FROM,
      to: [to],
      subject: 'Your ProPack code',
      html,
      text: `Your code for ProPack: ${code}\n\nThe code works for 10 minutes. If you did not ask for it, ignore this email`,
    }),
  })
  if (!res.ok) {
    console.error('Resend answered', res.status)
    throw new ApiError(502, 'MAIL_FAILED')
  }
}
