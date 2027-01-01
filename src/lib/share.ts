/** Opens the phone's share menu. False when there is none (then copy instead) */
export async function shareText(text: string, url: string): Promise<boolean> {
  if (typeof navigator.share !== 'function') return false
  try {
    await navigator.share({ text, url })
    return true
  } catch (error) {
    // Closing the share menu also counts as handled
    return error instanceof DOMException && error.name === 'AbortError'
  }
}
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Older way, also for plain http on the home Wi-Fi
    const area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  }
}
