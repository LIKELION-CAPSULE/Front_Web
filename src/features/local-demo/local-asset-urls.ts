/**
 * Model and engine URLs served by the dev server from `local-assets/` (server/local-assets.ts). Development only:
 * production code reaches these constants only behind `import.meta.env.DEV`, so no `/__local-assets` path ends up
 * in a production bundle (checked by searching the build output).
 */
import { byMate } from '../mates/mate-registry.ts'

export const LOCAL_MODEL_URL = '/__local-assets/chaerin/model.model3.json'
/**
 * 채린's v2-format (Aliving2D) bundle (the login's brand mate; the same folder as her registry `local.modelFolder`). Since
 * 2026-11-25 the local one is `chaerin-v3` (new top and neck art; same parts, expressions, outfits, motions and engine as
 * `chaerin-v2`). The `V2` in the names is the model format.
 */
export const LOCAL_V2_MODEL_URL = '/__local-assets/chaerin-v3/model/model.json'
export const LOCAL_V2_ENGINE_URL = '/__local-assets/chaerin-v3/engine/engine.js'
export const LOCAL_V2_PLAYER_URL = '/__local-assets/chaerin-v3/engine/player.js'
export const LOCAL_V2_REACTIONS_URL = '/__local-assets/chaerin-v3/engine/reactions.default.json'

/**
 * The v2 model fields (docs/MATE_MODEL_V2_CONTRACT.md) of each local mate, by catalog id, from the registry's
 * `local.modelFolder` (mounted by server/local-assets.ts).
 */
export const LOCAL_V2_MODELS = /* @__PURE__ */ byMate(({ local: { modelFolder } }) => ({
  format: 'aliving2d',
  modelJsonUrl: `/__local-assets/${modelFolder}/model/model.json`,
  engineUrl: `/__local-assets/${modelFolder}/engine/engine.js`,
  playerUrl: `/__local-assets/${modelFolder}/engine/player.js`,
  reactionsUrl: `/__local-assets/${modelFolder}/engine/reactions.default.json`,
} as const))
