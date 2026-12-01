import { handwritingSegments, type HandwritingId } from '../handwriting'
import '@/styles/handwriting.css'

/**
 * A mate's words in her handwriting font (the element around it carries `data-hand`, see handwriting.css). A character the
 * font lacks is drawn as its stand-in from CSS while the text itself keeps the original, so copying and screen readers
 * get the real line.
 */
export function HandText({ text, hand }: { text: string; hand?: HandwritingId }) {
  if (!hand) return <>{text}</>
  return (
    <>
      {handwritingSegments(text, hand).map((segment, index) =>
        typeof segment === 'string' ? segment : (
          <span key={index} className="hand-sub" data-sub={segment.shown}>
            <span className="hand-sub-original">{segment.original}</span>
          </span>
        ),
      )}
    </>
  )
}
