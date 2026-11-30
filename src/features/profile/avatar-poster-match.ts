/**
 * Which pre-rendered poster (src/assets/avatars/posters/, scripts/capture-avatar-posters.mjs) stands in for an avatar's
 * Live2D model while it loads. A poster is the model's held start frame (live2d-stage.ts `holdStart`) drawn on the 4:5
 * stage with that avatar's framing, so it is only right for the same model with the same `scale`/`offsetX`/`offsetY`.
 * The posters are of the production avatars (GET /api/avatars): a model is recognised by its path in the model bucket
 * (`haru/v1/Haru.model3.json`, which carries the model's version), whatever host serves it. Anything else (an avatar
 * added on the server later, a new model version, changed framing, the local mock's sample models) has no poster and
 * keeps the thumbnail stand-in.
 */
import type { ModelInfo } from '../../shared/api/types.ts'
import { detectModelFormat } from '../mate-render/mate-source.ts'

export type AvatarPosterEntry = {
  key: string
  /** The production avatar it was drawn for (for the record; matching goes by model and framing). */
  avatarId: number
  /** The model's path in the bucket, e.g. `hiyori/v1/hiyori_pro_t11.model3.json`. */
  model: string
  scale: number
  offsetX: number
  offsetY: number
}
export type AvatarPosterManifest = {
  /** Pixel size of the 2x file (the 1x file is half); always 4:5, the stage's shape. */
  size: [number, number]
  avatars: AvatarPosterEntry[]
}

/** The URL's path without query or hash (`https://cdn/x/haru/v1/Haru.model3.json?v=2` → `/x/haru/v1/Haru.model3.json`). */
function modelPath(modelJsonUrl: string): string {
  return (modelJsonUrl.split(/[?#]/)[0] ?? '').replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, '')
}

/** `url` points at `model` (its path ends with the whole `model` path, on a folder boundary). */
export function sameModel(modelJsonUrl: string, model: string): boolean {
  const path = modelPath(modelJsonUrl)
  return path === model || path.endsWith(`/${model}`)
}

const finite = (value: number | undefined, fallback: number) => typeof value === 'number' && Number.isFinite(value) ? value : fallback
const same = (a: number, b: number) => Math.abs(a - b) < 1e-6

/** The poster entry drawn for exactly this model and framing (the stage's defaults: scale 1, offsets 0), or null. */
export function findAvatarPoster(model: ModelInfo | undefined, manifest: AvatarPosterManifest): AvatarPosterEntry | null {
  if (!model?.modelJsonUrl || detectModelFormat(model.modelJsonUrl, model.format) !== 'cubism') return null
  const scale = finite(model.scale, 1)
  const offsetX = finite(model.offsetX, 0)
  const offsetY = finite(model.offsetY, 0)
  return manifest.avatars.find(entry => sameModel(model.modelJsonUrl!, entry.model)
    && same(entry.scale, scale > 0 ? scale : 1) && same(entry.offsetX, offsetX) && same(entry.offsetY, offsetY)) ?? null
}
