import type { MateProfile } from './catalog.ts'

/**
 * THE list of launch mates and everything the front end owns about each of them (one entry per mate). Adding a mate is
 * one entry here plus its asset files; docs/ADDING_A_MATE.md is the checklist. The server stays the source of truth for
 * what it sends (the mates list, ids, worlds/episodes, stage names, the persona's prompt): this holds only display copy
 * and front-end choices.
 *
 * Dependency-free (types only) so unit tests and every screen can read it without pulling assets: the stills are found
 * from `stills` by artwork.ts / record-stills.ts. Copy that only one screen needs stays in that screen's chunk, in a
 * table keyed by `MateId` so a new entry here fails the type check until it is filled:
 * - mate-tap.ts `TAP_LINES` (call screen: tap lines; voices in public/voice/tap/<id>/),
 * - records/mate-comment.ts `MATE_VOICES` (내 기록: the mate's comment lines),
 * - mate-world-samples.ts `WORLDS` (development and the local mock only; optional).
 */

/** Fixed lines a mate says on its own (mate-lines.ts). Conversation lines come from the server persona. */
export type MateLineKey =
  | 'greet' // connection start
  | 'returnAfterLong' // back after a long time
  | 'quiet' // no talk for a while
  | 'praised'
  | 'question' // asked something they did not know
  | 'farewell'
  | 'away' // left the seat (camera)
  | 'back' // back to the seat
  | 'breakStart'
  | 'breakEnd'
  | 'goalDone'
  | 'givingUp'
  | 'cheer'

/** Local mock reactions (API 18 types; `PRESENT` has none) → the v2 model's Korean expression label. */
export type LocalReactionType = 'AWAY' | 'RETURN' | 'IDLE_TALK'

/**
 * Where a still stands in the world window's picture box (MateWorldDialog), in percent of the box: `height` of the still,
 * `bottom` (negative: below the frame's foot) and `right`. The box is 16:10 on every screen, so the numbers hold at any width.
 */
export type WorldFigurePlacement = { height: number; bottom: number; right: number }

export type MateConfig = {
  /** Front-end key (routes `/mates/<id>`, `public/voice/tap/<id>/`, `src/assets/worlds/<id>/`). Never a server id. */
  id: string
  /** Display copy (catalog.ts `MateProfile`): home card, detail, call header, handwriting font. */
  profile: Omit<MateProfile, 'id'>
  /**
   * Server names that map to this mate (catalog.ts `launchMateId`), the preferred one first: a server card with an
   * earlier name wins when several map here. Compared without spaces and case.
   */
  serverNames: readonly string[]
  /**
   * Folder of the bundled stills under src/assets/characters/: `<stills>-{card,hero,avatar,full}.webp`,
   * `record/{laugh,happy}.webp` (+ `record/<outfit name>/…` per other episode outfit) and `call/<outfit name>.webp`
   * (scripts/render-mate-stills.mjs, render-record-stills.mjs; looked up by record-stills.ts and call-stills.ts
   * `callStillFor`).
   */
  stills: string
  /** Capsule and accent colour: the brand capsule (only the brand mate) or a hue inside `MATE_HUE_RANGE` (225–320). */
  color: 'brand' | { hue: number }
  /** Fixed lines in the mate's own voice (mate-lines.ts). */
  lines: Readonly<Record<MateLineKey, string>>
  /**
   * Optional placement of this mate's figure in the world window (default: `DEFAULT_WORLD_FIGURE`, 채린's). `outfit`: the
   * server's outfit image of a world; `still`: the bundled full still shown when a world has none. Set it for a mate
   * whose images end higher than 채린's (a waist-up cut): size and sink it so the cut edge falls below the frame's foot
   * and the picture reads as a bust shot framed by the box, not as a body with nothing under it.
   */
  worldFigure?: Partial<Record<'outfit' | 'still', WorldFigurePlacement>>
  /** The local mock (development only): how it plays this mate as the server would. */
  local: {
    /** Server mate id (= character id) the mock gives this mate. */
    characterId: number
    /** The name the mock's server sends (may differ from the display name, as production does: 서진 → 서도현). */
    serverName: string
    /** Which of `lines` is the scripted chat reply and which the closing line. */
    replyLine: MateLineKey
    closingLine: MateLineKey
    /** A model face per sentence of the scripted reply (20 · 28 `lines`); the first is the reply's face. */
    replyFaces: readonly string[]
    /** Faces of the scripted reactions; their lines are `away` · `back` · `quiet`. */
    reactionFaces: Readonly<Record<LocalReactionType, string>>
    /** Folder of the v2 model bundle under local-assets/ (mounted by server/local-assets.ts). */
    modelFolder: string
  }
}

/** 채린's placement (the default): her stills end above the knees, so a still this size, set a little low, is cut by the frame's foot. */
export const DEFAULT_WORLD_FIGURE: WorldFigurePlacement = { height: 112, bottom: -14, right: 6 }

const DOHYUN_WORLD_FIGURE: WorldFigurePlacement = { height: 122, bottom: -30, right: 6 }

/**
 * The launch mates in catalogue order (home cards, 내 메이트). Only approved characters belong here (user decisions:
 * 채린 2026-11-22, 서도현 2026-11-25).
 */
export const MATES = [
  {
    // Persona 2026-11-25 (team template; name tag 강채린). 전연령 by user decision (the template says 15+). No romance:
    // a classmate and after-school study partner.
    id: 'chaerin',
    profile: {
      name: '채린',
      introduction: '남들한텐 차갑지만 너한테만 따뜻한 갸루 짝꿍',
      description: '',
      role: '함께 공부하는 학생',
      intro: '모든 수업이 끝나고 교실에 남아서 자습을 하는 상황',
      firstLine: '내가 어쩌다가 너랑 단둘이 공부를 하게 됐지… 야! 책이나 봐!',
      farewellLine: '내일도 늦으면 딸기우유 쏘는 거다. …조심히 가.',
      tags: [],
      ageRating: 'all',
      relationTag: '짝꿍형',
      callTag: '같은 반 짝꿍',
      // 나눔손글씨 펜: a girl's quick, round hand.
      handwriting: 'nanum-pen',
    },
    serverNames: ['채린'],
    stills: 'chaerin-v2',
    color: 'brand',
    /**
     * Persona 2026-11-25, short blunt 반말: 「~거든?」 「~잖아.」 「…뭐.」 「됐어.」 「착각하지 마.」 「책이나 봐!」.
     * greet · returnAfterLong · quiet · praised · question · farewell are the persona's own lines; the rest were
     * written in her voice and confirmed by the user as they are (2026-11-25, docs/MATE_MODEL_V2_CONTRACT.md).
     */
    lines: {
      greet: '…왔냐. 늦었잖아. 빨리 앉기나 해.',
      returnAfterLong: '뭐야, 살아 있었네? …딱히 기다린 건 아니거든.',
      quiet: '…야, 졸아? 모르는 거 있으면 그냥 물어봐. 안 잡아먹어.',
      praised: '뭐래, 갑자기 왜 그래? …뭐 사줄 거 있으면 그냥 말해.',
      question: '…그거 나도 몰라. 같이 찾아보든가. 너 혼자 끙끙대는 거 보기 답답하니까.',
      farewell: '내일도 늦으면 딸기우유 쏘는 거다. …조심히 가.',
      away: '어디 가? …빨리 와. 심심해서 그러는 거 아니거든?',
      back: '왔네. 늦었잖아. …됐어, 책이나 봐!',
      breakStart: '쉬어? …뭐, 잠깐만이다. 오는 길에 딸기우유나 사 와.',
      breakEnd: '다 쉬었지? 이제 책이나 봐!',
      goalDone: '다 했네? …뭐, 오늘은 좀 봐줄게. 수고했어.',
      givingUp: '벌써 포기하게? 됐어, 조금만 더 해. 나도 할 거니까.',
      cheer: '너 할 수 있잖아. …착각하지 마, 응원하는 거 아니거든?',
    },
    local: {
      characterId: 990301,
      serverName: '채린',
      replyLine: 'question',
      closingLine: 'goalDone',
      replyFaces: ['웃음', '수줍음', '삐짐'],
      reactionFaces: { AWAY: '삐짐', RETURN: '웃음', IDLE_TALK: '하품' },
      // Since 2026-11-25 the local 채린 is `chaerin-v3` (new top and neck art; same parts, expressions and engine as v2).
      modelFolder: 'chaerin-v3',
    },
  },
  {
    // Model bundle `seojin` (local-assets/seojin, src/assets/characters/seojin); the persona's name is 서도현.
    id: 'dohyun',
    profile: {
      name: '서도현',
      introduction: '말은 퉁명스러워도 늘 곁에 있는 무뚝뚝한 소꿉친구',
      description: '',
      role: '어릴 때부터 함께 자란 소꿉친구이자 공부 메이트',
      intro: '시험을 앞둔 주말 오후, 늘 함께 공부하던 동네 독서실에서 마주 앉은 상황',
      firstLine: '왔냐. 네 자리 맡아놨으니까 앉아. …뭐 해, 공부 안 하고.',
      farewellLine: '벌써 가냐. …그래, 내일 보자. 조심히 가고.',
      tags: [],
      ageRating: 'all',
      relationTag: '소꿉친구형',
      callTag: '오랜 소꿉친구',
      // 나눔손글씨 붓: a boy's heavy, blunt strokes (user decision 2026-12-01, after comparing four candidates).
      handwriting: 'nanum-brush',
    },
    // 서진 is the server name of the boy mate whose persona is 서도현 here (name to be settled with the backend/PM;
    // docs/API_FRONT_GAP_2026-11-25.md §17). His own name first: 서도현 wins over 서진.
    serverNames: ['서도현', '도현', '서진'],
    // Temporary stills rendered from the model (scripts/render-mate-stills.mjs) until the illustrated ones arrive.
    stills: 'seojin',
    // His images (the server's outfit stills and the bundled one) are waist-up cuts: the jacket hem ends ~80% down the
    // picture. A little larger than 채린's and sunk so that hem (and the sweater's, ~85%) falls below the frame's foot
    // (2026-12-01: the cut must not show); same face height and right anchor as 채린's, in front of the scene's props.
    worldFigure: { outfit: DOHYUN_WORLD_FIGURE, still: DOHYUN_WORLD_FIGURE },
    // 2026-11-25: the blue-violet kept for the 남학생 placeholder until he launched.
    color: { hue: 230 },
    /** Persona 2026-11-25. */
    lines: {
      greet: '왔냐. 자리 맡아놨어. 가방 내려놓고 앉아.',
      returnAfterLong: '너 요즘 안 보이더라. …뭐, 바빴냐?',
      quiet: '왜 이렇게 조용해. 졸리면 잠깐 쉬든가.',
      praised: '뭘 새삼스럽게. 원래 이 정도는 했잖아.',
      question: '잠깐 봐봐. …아, 이거네. 여기부터 다시 해.',
      farewell: '벌써 가냐. …그래, 내일 보자. 조심히 가고.',
      away: '어디 가냐. 금방 올 거지?',
      back: '왔냐. 책 펴놨으니까 이어서 해.',
      breakStart: '이제 쉬냐. 고생했네. 뭐 마실래?',
      breakEnd: '다 쉬었으면 시작하자. 나도 이거 마저 풀게.',
      goalDone: '다 했네. 오늘 좀 열심히 했다? 수고했어.',
      givingUp: '하기 싫은 건 알겠는데, 조금만 더 하자. 나도 할게.',
      cheer: '야, 너무 조급해하지 마. 너 원래 끝까지 하면 해내잖아.',
    },
    local: {
      characterId: 990302,
      // The production server name, so the mock exercises the name mapping as the real server does.
      serverName: '서진',
      replyLine: 'question',
      closingLine: 'goalDone',
      replyFaces: ['집중', '행복', '집중'],
      reactionFaces: { AWAY: '삐짐', RETURN: '웃음', IDLE_TALK: '집중' },
      // The engine files are byte-identical to chaerin-v2/v3's.
      modelFolder: 'seojin',
    },
  },
] as const satisfies readonly MateConfig[]

export type MateId = (typeof MATES)[number]['id']

/**
 * The brand mate: the login, doze, attendance and onboarding art is hers, she owns the brand capsule colour, and
 * fallbacks that need some mate (a preview without a selection, the shared login reaction lines) use her.
 */
export const BRAND_MATE_ID = 'chaerin' satisfies MateId

export function isMateId(id: string | undefined | null): id is MateId {
  return typeof id === 'string' && MATES.some(mate => mate.id === id)
}

/** The registry entry of a front-end mate id (unknown ids, server ids and names: undefined). */
export function mateConfig(id: string | undefined | null): MateConfig | undefined {
  return isMateId(id) ? MATES.find(mate => mate.id === id) : undefined
}

/** A table with one value per registered mate, in catalogue order (for derived lookups). */
export function byMate<T>(value: (mate: (typeof MATES)[number]) => T): Readonly<Record<MateId, T>> {
  return Object.fromEntries(MATES.map(mate => [mate.id, value(mate)])) as Record<MateId, T>
}

/** Where a mate's figure stands in the world window; unknown mates and mates without a setting get `DEFAULT_WORLD_FIGURE`. */
export function worldFigurePlacement(mateId: string | undefined | null, kind: 'outfit' | 'still'): WorldFigurePlacement {
  return mateConfig(mateId)?.worldFigure?.[kind] ?? DEFAULT_WORLD_FIGURE
}
