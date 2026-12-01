import chaerinLaugh from '@/assets/characters/chaerin-v2/record/laugh.webp'
import chaerinContempt from '@/assets/characters/chaerin-v2/record/contempt.webp'
import dohyunLaugh from '@/assets/characters/seojin/record/laugh.webp'
import dohyunContempt from '@/assets/characters/seojin/record/contempt.webp'
import { DEFAULT_EXPRESSION_MAPPING } from '@/features/auth/login-backgrounds/desktop/desktop-config'
import { toV2ExpressionName } from '@/features/mate-render/expression-map'

/** The face the connection record gives the model (MatePreview `mode="record"`): `celebrate` after a stage-up. */
export type RecordExpression = 'smile' | 'celebrate'

/** The expression file the record page sets on the model for `expression` (MatePreview's scheduler request). */
export function recordExpressionFile(expression: RecordExpression): string {
  return expression === 'celebrate' ? DEFAULT_EXPRESSION_MAPPING.shinyFound : DEFAULT_EXPRESSION_MAPPING.greet
}

/**
 * Hero-view stills of each mate's production model wearing a record face, once it has settled
 * (scripts/render-record-stills.mjs), by v2 expression name.
 */
const RECORD_STILLS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  chaerin: { laugh: chaerinLaugh, contempt: chaerinContempt },
  dohyun: { laugh: dohyunLaugh, contempt: dohyunContempt },
}

/**
 * The still the connection record shows before (and instead of) the model: the hero still's view with the model's own
 * record face, so swapping to the model changes neither face, size nor place. Undefined (the hero still) for a mate or
 * face without one.
 */
export function recordStillImage(mateId: string, expression: RecordExpression): string | undefined {
  const name = toV2ExpressionName(recordExpressionFile(expression))
  if (!name) return undefined
  const stills = Object.hasOwn(RECORD_STILLS, mateId) ? RECORD_STILLS[mateId] : undefined
  return stills && Object.hasOwn(stills, name) ? stills[name] : undefined
}
