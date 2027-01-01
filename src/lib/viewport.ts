// Dialogs sit at the bottom of the screen on phones. When the on-screen keyboard opens, the browser may
// keep the page the same size and just cover the bottom (Android Chrome by default, iPhone always), so
// the dialog would hide behind the keyboard (owner, 25 Nov 2026). This gives an overlay the visible
// part of the screen instead: top and height of window.visualViewport, updated as the keyboard moves.
// index.html also asks Chrome to shrink the page with the keyboard (interactive-widget=resizes-content).
import { useEffect, useState, type CSSProperties } from 'react'

export function useVisibleArea(): CSSProperties {
  const [area, setArea] = useState<CSSProperties>({})
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const update = () => setArea({ top: vv.offsetTop, height: vv.height, bottom: 'auto' })
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [])
  return area
}
