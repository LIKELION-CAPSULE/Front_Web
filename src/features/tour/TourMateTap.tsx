import { useLayoutEffect, useState } from 'react'
import { appZoom } from '@/shared/lib/app-zoom'
import { MATE_FACE_AREA } from './tour-steps'
import { pressPracticeMate } from './tour-tap'

type Box = { left: number; top: number; width: number; height: number }

/** The mate's face on the practice call (screen px), or null while it is not drawn. */
function faceBox(): Box | null {
  const rect = document.querySelector('[data-tour="call-mate"] .connection-mate-figure')?.getBoundingClientRect()
  if (!rect || !rect.width || !rect.height) return null
  const area = MATE_FACE_AREA
  return {
    left: rect.left + rect.width * area.left,
    top: rect.top + rect.height * area.top,
    width: rect.width * (area.right - area.left),
    height: rect.height * (area.bottom - area.top),
  }
}

/**
 * 「대화·반응」 step: a press on the practice mate's face (an invisible button over it, in the tour layer — the screen
 * under the tour is inert) reacts like the real call: a small hop and one of her lines in the dialogue box
 * (TourCallPage.tsx hears it through tour-tap.ts). A soft ring invites the press until the first one. Keyboard: the same
 * button, 「○○ 쓰다듬기」 as on the real call.
 */
export function TourMateTap({ name, reduced }: { name: string; reduced: boolean }) {
  const [box, setBox] = useState<Box | null>(null)
  const [pressed, setPressed] = useState(false)

  useLayoutEffect(() => {
    const measure = () => setBox((old) => {
      const next = faceBox()
      if (!old || !next) return next
      const same = (['left', 'top', 'width', 'height'] as const).every((edge) => Math.abs(old[edge] - next[edge]) < 0.5)
      return same ? old : next
    })
    measure()
    const figure = document.querySelector('[data-tour="call-mate"] .connection-mate-figure')
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    if (figure) observer?.observe(figure)
    window.addEventListener('resize', measure)
    return () => { observer?.disconnect(); window.removeEventListener('resize', measure) }
  }, [])

  if (!box) return null
  const zoom = appZoom()
  return (
    <button
      type="button"
      className="tour-mate-tap"
      aria-label={`${name} 쓰다듬기`}
      data-pressed={pressed || undefined}
      data-reduced={reduced || undefined}
      style={{ left: box.left / zoom, top: box.top / zoom, width: box.width / zoom, height: box.height / zoom }}
      onClick={() => { setPressed(true); pressPracticeMate() }}
    >
      <span className="tour-mate-tap-ring" aria-hidden="true" />
    </button>
  )
}
