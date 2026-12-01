import { useEffect, useState } from 'react'
import { loadHandwriting } from './handwriting-fonts'
import type { HandwritingId } from './handwriting.ts'

/**
 * The handwriting a line is drawn in once its font is ready: `hand` is the id then (put it on the line's element as
 * `data-hand`), undefined before that and for good when the font cannot load or the mate has none. `pending` is true
 * while it loads, so the line can stay invisible for that moment instead of showing in Pretendard and then switching.
 */
export function useHandwriting(id: HandwritingId | undefined, text: string): { hand: HandwritingId | undefined; pending: boolean } {
  const [done, setDone] = useState<{ key: string; ok: boolean } | null>(null)
  const key = id ? `${id}:${text}` : ''
  useEffect(() => {
    if (!id || !text) return
    let cancelled = false
    void loadHandwriting(id, text).then((ok) => { if (!cancelled) setDone({ key, ok }) })
    return () => { cancelled = true }
  }, [id, text, key])
  // Once ready the line keeps its font even while a changed line loads its few extra slices.
  const ready = Boolean(id && done?.ok && done.key.startsWith(`${id}:`))
  return { hand: ready ? id : undefined, pending: Boolean(id && text) && !done?.key.startsWith(`${id}:`) }
}
