import { DEFAULT_EXPRESSION_MAPPING } from '@/features/auth/login-backgrounds/desktop/desktop-config'
import { toV2ExpressionName } from '@/features/mate-render/expression-map'
import { lookupRecordStill, type CallStillManifest } from './call-still-lookup.ts'

/** The face the connection record gives the model (MatePreview `mode="record"`): `celebrate` after a stage-up. */
export type RecordExpression = 'smile' | 'celebrate'

/**
 * The stage-up face (2026-12-01): `happy` (v2; Cubism `files/005.exp3.json`), the eyes-closed open smile — the brightest
 * of the models' faces, unlike the usual record face (`laugh`). The record page's own: the login reaction
 * `shinyFound` (`files/006`, `contempt`) is not this.
 */
export const RECORD_CELEBRATE_EXPRESSION = 'files/005.exp3.json'

/** The expression file the record page sets on the model for `expression` (MatePreview's scheduler request). */
export function recordExpressionFile(expression: RecordExpression): string {
  return expression === 'celebrate' ? RECORD_CELEBRATE_EXPRESSION : DEFAULT_EXPRESSION_MAPPING.greet
}

/**
 * Hero-view stills of each mate's production model wearing a record face, once it has settled
 * (scripts/render-record-stills.mjs): `src/assets/characters/<stills>/record/<v2 expression name>.webp` in the default
 * outfit and `record/<outfit name>/<v2 expression name>.webp` in each other outfit the server's episodes use (listed in
 * `record/record.json`), where `<stills>` is the registry entry's folder (mate-registry.ts). Only URLs are bundled.
 */
const RECORD_FILES = {
  root: '../../assets/characters/',
  stills: import.meta.glob<string>(['../../assets/characters/*/record/*.webp', '../../assets/characters/*/record/*/*.webp'], { eager: true, import: 'default', query: '?url' }),
  manifests: import.meta.glob<CallStillManifest>('../../assets/characters/*/record/record.json', { eager: true, import: 'default' }),
}

/**
 * The still the connection record shows before (and instead of) the model: the hero still's view with the model's own
 * record face and the call's outfit (`outfit`, a server code; null/undefined: the default), so swapping to the model
 * changes neither face, outfit, size nor place. Undefined (the hero still) for a mate or face without one.
 */
export function recordStillImage(mateId: string, expression: RecordExpression, outfit?: string | null): string | undefined {
  const name = toV2ExpressionName(recordExpressionFile(expression))
  return name ? lookupRecordStill(RECORD_FILES, mateId, name, outfit) : undefined
}
