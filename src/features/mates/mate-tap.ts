/**
 * Tapping the mate on the connection screen (and in the PIP window): a short local reaction — a face for a moment, a
 * small nod, and one of her own short lines in her voice — with no server call and no credits. Dependency-free apart
 * from the registry (tests/mate-tap.test.ts).
 *
 * - Seven lines per episode (the connection's scene, 16 `episode`), picked at random, never the same one twice in a row.
 *   Written from each mate's character sheet and scene (backend `characters/<code>/profile.yml`). Nothing describes what
 *   she is doing with her hands: she is on screen, so a line like "I'm wiping the board" would not match what you see.
 * - Each line has a pre-made voice in `public/voice/tap/<mate>/EP0<n>-<i>.mp3` (ElevenLabs, the mate's own voice and
 *   model, 2026-12-01). Changing a line means making its mp3 again.
 * - The face goes in at the expression director's lowest priority ('motion', like a gesture): a line or a state change
 *   on screen is never replaced; it returns after `TAP_FACE_MS`.
 * - One reaction per `TAP_COOLDOWN_MS`: taps in between do nothing (they never pile up).
 * - While a chat reply is on its way, typing or speaking, a tap does nothing (the reply has the stage).
 */

import { isMateId, type MateId } from './mate-registry.ts'

export const TAP_COOLDOWN_MS = 1500
export const TAP_FACE_MS = 1800

/** [face, line]. Faces are v2 expression names (mate-render/expression-map.ts). */
type TapLine = readonly [face: string, line: string]

/**
 * Per mate, per episode (index 0 = EP01): seven lines each. Every registry mate (mate-registry.ts) has an entry — a new
 * one fails the type check until its lines are here; they stay out of the registry so only the call screen loads them.
 */
const TAP_LINES: Readonly<Record<MateId, readonly (readonly TapLine[])[]>> = {
  chaerin: [
    [ // EP01 노을 진 방과 후 교실
      ['contempt', '…왜. 화면은 왜 눌러.'],
      ['sulky', '야, 나 지금 바쁘거든? …아마도.'],
      ['focus', '뭐. 할 말 있으면 해. …없으면 말고.'],
      ['sulky', '또 축구공인 줄 알았잖아. 놀래키지 마.'],
      ['shy', '주번이라 나만 남은 거야. …딱히 너 기다린 거 아니고.'],
      ['focus', '…뭐야, 심심해? 나도 별로 안 바빠, 뭐.'],
      ['sulky', '화면 너머로 찌르지 마. …다 보이거든?'],
    ],
    [ // EP02 단둘이 남은 야자실
      ['focus', '쉿. 감독 쌤 아직 안 갔어.'],
      ['yawn', '…뭐야. 이 시간엔 졸리단 말이야.'],
      ['shy', '서랍? 아무것도 없어. …컵라면 같은 거 없다고.'],
      ['happy', '지금 나오는 노래 좋다. …나중에 알려 줄게.'],
      ['laugh', '왜, 너도 배고파? …나만 그런 거 아니네.'],
      ['focus', '조용한 건 좋은데, 너무 조용하니까 좀 이상하다.'],
      ['shy', '…불렀어? 아니면 그냥 눌러 본 거야?'],
    ],
    [ // EP03 주말 오후의 카페
      ['laugh', '뭐 봐? 케이크는 안 줄 거거든?'],
      ['sulky', '…뭐야. 갑자기 부르니까 놀랐잖아.'],
      ['shy', '이 후드 큰 거 알아. …그만 봐.'],
      ['laugh', '딸기라떼 한 입 줄까? …화면 너머라 못 주네, 아쉽다.'],
      ['contempt', '다이어리는 안 보여 줄 거야. 궁금해도 참아.'],
      ['happy', '왜 불러. 오늘 기분 좋으니까 봐준다.'],
      ['contempt', '커피 마시는 거 아니지? 쓴 걸 왜 마시는지 이해가 안 돼.'],
    ],
    [ // EP04 불 켜진 학교 도서관
      ['sulky', '쉿…! 여기 도서관이야.'],
      ['laugh', '사서 쌤이 쳐다봐. …너 때문이야.'],
      ['shy', '2권 어디 있는지 알아? …확인하는 거야, 그냥.'],
      ['laugh', '반납 사흘 늦은 거 비밀이다. …알았지?'],
      ['focus', '…불렀어? 작게 말해, 작게.'],
      ['laugh', '웃기지 마. 웃음 참느라 죽겠으니까.'],
      ['shy', '왜. …심심하면 나랑 만화 얘기나 하든가.'],
    ],
    [ // EP05 하얀 채린의 방
      ['shy', '뭐 봐? 선반은 보지 말라니까.'],
      ['happy', '굿즈 어디 둘지 고민인데, 너라면 어디 둘 거야? …그냥 물어보는 거야.'],
      ['laugh', '방 정리한다고 해 놓고 아무것도 안 했어. …비밀이다.'],
      ['shy', '…너한테는 괜찮아. 이 방 보여 주는 거.'],
      ['yawn', '아, 왜. 막 침대에 누우려던 참인데.'],
      ['happy', '불렀어? 마침 심심했어. …조금.'],
      ['sulky', '수면양말이 뭐 어때서. 따뜻하거든?'],
    ],
  ],
  dohyun: [
    [ // EP01 도서관에서
      ['focus', '왜. 여기 도서관이라 크게 못 말해.'],
      ['contempt', '범인 거의 알 것 같은데 왜 부르냐.'],
      ['laugh', '또 그러네. 할 말 있으면 해.'],
      ['focus', '이 소설 범인, 너도 알면 놀랄걸.'],
      ['laugh', '심심하냐? 이거 다 읽으면 빌려줄게.'],
      ['focus', '어, 듣고 있어. 말해.'],
      ['sulky', '건드리지 마. 지금 제일 재밌는 데라고.'],
    ],
    [ // EP02 나 알바 중인데
      ['focus', '나 알바 중이다. …지금은 손님 없으니까 괜찮아.'],
      ['focus', '잠깐만, 손님. …아, 그냥 지나가네.'],
      ['laugh', '너 좋아하는 그 과자, 새로 들어왔더라.'],
      ['contempt', '왜. 일하는 중이라 길게 못 해.'],
      ['focus', '오늘 신상 들어왔는데 맛있으려나. …먹어 보고 알려 줄게.'],
      ['laugh', '또 눌렀냐. 계산대에서 혼자 웃으면 이상해 보이잖아.'],
      ['yawn', '아, 계속 서 있으니까 다리 아프네. …괜찮아.'],
    ],
    [ // EP03 커피 한 잔
      ['focus', '왜. 커피 식기 전에 마셔야 돼.'],
      ['happy', '여기 케이크 하나 시킬까. …너도 먹을 거면 말해.'],
      ['happy', '이렇게 켜 놓고 각자 하는 거, 나쁘지 않네.'],
      ['contempt', '노트북 화면 보지 마. 별거 없어.'],
      ['laugh', '또 그러네. 부르기만 하고 말은 안 하고.'],
      ['laugh', '커피 한 잔 더 시킬까. …너 때문에 오래 앉아 있네.'],
      ['shy', '어, 왜. …그냥 불러 본 거면, 그것도 괜찮고.'],
    ],
    [ // EP04 한 판만 더
      ['focus', '잠깐, 이 판만. …아니다, 말해.'],
      ['sulky', '방금 봤냐? 그건 렉이었어.'],
      ['happy', '이겼다. …봤어? 못 봤으면 말고.'],
      ['focus', '헤드셋 쓰고 있어도 다 들려. 왜.'],
      ['focus', '라면이나 시킬까. 너도 배고프면 뭐 좀 먹어.'],
      ['contempt', '또 눌렀냐. 지금 중요한 순간인데.'],
      ['laugh', '한 판만 더. …진짜 한 판만.'],
    ],
    [ // EP05 서도현의 방
      ['contempt', '안경 쓴 거 처음 보는 것처럼 보지 마.'],
      ['shy', '왜. …집이라 그런가, 네가 부르니까 반갑네.'],
      ['laugh', '어릴 때 우리 집 앞에서 숨바꼭질하던 거 기억나냐?'],
      ['focus', '요즘 뭐 하고 지냈냐. …그냥 궁금해서.'],
      ['yawn', '아, 오늘따라 졸리네. …어, 듣고 있어.'],
      ['happy', '이렇게 있는 거 편하다. 너랑은 그냥 그래.'],
      ['laugh', '또 그러네. 할 말 생각나면 그때 해, 기다릴게.'],
    ],
  ],
}

/** `audio` = the line's pre-made voice (same-origin path), null when there is none. */
export type TapReaction = { face: string; line: string; audio: string | null }

const FALLBACK: TapReaction = { face: 'happy', line: '응?', audio: null }

export class MateTap {
  private lastAt = -Infinity
  private last = -1
  private random: () => number
  constructor(random: () => number = Math.random) { this.random = random }
  /**
   * A reaction for a tap at `now`, or null (cooling down, or the mate is answering). `episode` is the connection's scene
   * number (1 = EP01); none or one she does not have takes her first scene.
   */
  tap(mateId: string, episode: number | null, busy: boolean, now: number = performance.now()): TapReaction | null {
    if (busy || now - this.lastAt < TAP_COOLDOWN_MS) return null
    this.lastAt = now
    const scenes = isMateId(mateId) ? TAP_LINES[mateId] : undefined
    if (!scenes) return FALLBACK
    const scene = episode && episode >= 1 && episode <= scenes.length ? episode : 1
    const lines = scenes[scene - 1]!
    // Random, but never the line just said (a pick that lands on it moves one on).
    let index = Math.floor(this.random() * lines.length)
    if (index === this.last && lines.length > 1) index = (index + 1) % lines.length
    this.last = index
    const [face, line] = lines[index]!
    return { face, line, audio: `/voice/tap/${mateId}/EP${String(scene).padStart(2, '0')}-${index + 1}.mp3` }
  }
}

/**
 * Whether a point is on the mate (roughly her face and body): the middle 44% of the tile's width, from 8% down to the
 * bottom. The tile frames her the same way on every size (call framing), so a box in tile fractions is enough.
 */
export function onMate(rect: { left: number; top: number; width: number; height: number }, x: number, y: number) {
  const fx = (x - rect.left) / rect.width
  const fy = (y - rect.top) / rect.height
  return fx >= 0.28 && fx <= 0.72 && fy >= 0.08 && fy <= 1
}
