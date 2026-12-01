import { outfitNameFor } from '../mate-render/outfit.ts'
import { mateConfig } from './mate-registry.ts'

/** call.json (scripts/render-record-stills.mjs): the model's outfits the call stills were rendered for. */
export type CallStillManifest = { outfits?: readonly { name?: string; label?: string }[] }

/** The bundled call stills, keyed by path as `import.meta.glob` gives them (call-stills.ts). */
export type CallStillFiles = {
  /** `<root>/<stills>/call/<outfit name>.webp` → URL */
  stills: Readonly<Record<string, string>>
  /** `<root>/<stills>/call/call.json` → its content */
  manifests: Readonly<Record<string, CallStillManifest>>
  /** The folder holding the mates' still folders, as the keys spell it (e.g. `../../assets/characters/`). */
  root: string
}

/**
 * The call still of `mateId` wearing the server's outfit code (null/undefined → the model's `default`), matched to the
 * model's outfits as the renderer does (outfit.ts `outfitNameFor`), so the still wears what the live model wears;
 * `fallback` for a mate or outfit without one (glob-free, so the unit tests run it; call-stills.ts `callStillFor`).
 */
export function lookupCallStill(
  files: CallStillFiles,
  mateId: string | undefined | null,
  outfitCode: string | null | undefined,
  fallback?: string,
): string | undefined {
  const folder = mateConfig(mateId)?.stills
  if (!folder) return fallback
  const base = `${files.root}${folder}/call/`
  const manifest = files.manifests[`${base}call.json`]
  if (!manifest) return fallback
  return files.stills[`${base}${outfitNameFor(manifest.outfits, outfitCode)}.webp`] ?? fallback
}

/**
 * The connection record's still of `mateId` with the record face `face` (a v2 expression name) wearing the server's
 * outfit code: `<root>/<stills>/record/<face>.webp` for the default outfit, `record/<outfit name>/<face>.webp` for
 * another outfit listed in `record/record.json` (`manifests` key `<root>/<stills>/record/record.json`). An outfit without
 * stills of its own (one no episode wears) gets the default outfit's; undefined for a mate or face without one.
 */
export function lookupRecordStill(
  files: CallStillFiles,
  mateId: string | undefined | null,
  face: string,
  outfitCode: string | null | undefined,
): string | undefined {
  const folder = mateConfig(mateId)?.stills
  if (!folder) return undefined
  const base = `${files.root}${folder}/record/`
  const name = outfitNameFor(files.manifests[`${base}record.json`]?.outfits, outfitCode)
  return (name !== 'default' ? files.stills[`${base}${name}/${face}.webp`] : undefined) ?? files.stills[`${base}${face}.webp`]
}
