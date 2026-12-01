import type { ExpressionRef, MessageLine } from '../../shared/api/types.ts'
import { SPEECH_AFTER_TALK_MS } from './live2d-constants.ts'

/*
 * A chat reply's faces sentence by sentence (20 · 28 `done` `lines`, 2026-12-01). Pure: ConnectionPage turns the
 * plan into expression cues (the director and scheduler do the timing, as for every other face).
 *
 * - Voice turns: each 28 `audio` piece carries its sentence's face and is shown when the piece starts playing
 *   (voice-player.ts `begin(onStart)`), so no plan is needed there.
 * - Text turns: a sentence's face is shown when the dialogue box starts typing it. Positions are counted in letters
 *   without spaces, so the box's pages (sentences trimmed and joined with one space) and the server's line text
 *   (joined with one space) line up whatever the spacing.
 */

/** Letters that are not white space: the unit the dialogue box reports and the plan's sentence starts use. */
export function letterCount(text: string) {
  let count = 0
  for (const letter of text) if (!/\s/.test(letter)) count++
  return count
}

/** A line's face: the server's `expression` (its `file` first, then its `name`), else the bare `emotion` name. */
export function lineFace(line: MessageLine): ExpressionRef | null {
  if (line.expression && (line.expression.file || line.expression.name)) return line.expression
  return line.emotion ? { name: line.emotion, file: null } : null
}

/** The same face (so a cue would change nothing). */
export function sameFace(a: ExpressionRef | null | undefined, b: ExpressionRef | null | undefined) {
  return Boolean(a && b) && (a!.file || null) === (b!.file || null) && (a!.name || null) === (b!.name || null)
}

/** `starts[i]`: letters before sentence `i`; `faces[i]`: its face (null keeps the face before). */
export type LineFacePlan = { starts: number[]; faces: (ExpressionRef | null)[] }

/**
 * The plan for a reply of more than one sentence, or null: no `lines` (an old server), a single line (one face, as
 * before), or lines whose letters do not add up to the reply shown (`content`) — the positions would point at the
 * wrong sentence, so the reply keeps its first face.
 */
export function lineFacePlan(content: string | undefined, lines: readonly MessageLine[] | undefined): LineFacePlan | null {
  if (!content || !lines || lines.length < 2) return null
  const starts: number[] = []
  let letters = 0
  for (const line of lines) { starts.push(letters); letters += letterCount(line.content) }
  if (letters !== letterCount(content)) return null
  return { starts, faces: lines.map(lineFace) }
}

/** The sentence being typed once `shown` letters are on screen (the first one before any letter shows). */
export function lineAt(plan: LineFacePlan, shown: number) {
  let index = 0
  for (let i = 1; i < plan.starts.length; i++) if (shown > plan.starts[i]!) index = i
  return index
}

/**
 * The face to cue when `shown` letters are on screen and sentence `applied` was the last one handled: the face of the
 * newest sentence reached since (skipping sentences without a face: the face before stays), or null when nothing
 * changes. `line` is the sentence now reached, to remember as handled.
 */
export function nextLineFace(plan: LineFacePlan, applied: number, shown: number): { line: number; face: ExpressionRef | null } {
  const line = Math.max(applied, lineAt(plan, shown))
  let face: ExpressionRef | null = null
  for (let i = line; i > applied; i--) if (plan.faces[i]) { face = plan.faces[i]!; break }
  return { line, face }
}

/** What a reply's faces need from 20 · 28 `done`. */
export type ReplyFacesDone = { requestId?: string; content?: string; expression?: ExpressionRef | null; lines?: MessageLine[]; voice?: boolean }

/** One reply's faces, from its send until the next one (`ReplyFaces.begin`). */
export type ReplyFaceTurn = {
  /** A voice piece started sounding (voice-player.ts `begin(onStart)`): its face, if it has one. */
  piece: (audio: { expression?: ExpressionRef | null }) => void
  /** The voice is over (`audio_end`, or the stream closed); `pieces`: how many came. */
  voiceEnded: (pieces: number) => void
  /** `done` (or the 20 response): the reply's faces. */
  done: (result: ReplyFacesDone) => void
}

type Turn = {
  show: (face: ExpressionRef, text: string | undefined) => void
  last: ExpressionRef | null
  text?: string
  /** The dialogue box's line of this reply (DemoProvider's message id). */
  key?: string
  plan: LineFacePlan | null
  /** The sentence last handled while typing; -1 before `done`. */
  applied: number
  /** When the face was last shown or the box last typed into this reply (`ReplyFaces` clock): the face is held while she talks. */
  aliveAt: number
  /** The voice's pieces carry the faces (a voiced turn whose voice has not ended empty). */
  byVoice: boolean
  /** A piece's face was shown: `done`'s first face is older than what is on screen. */
  pieceShown: boolean
  /** The voice ended with no piece at all. */
  voiceGone: boolean
}

/**
 * The call screen's reply faces (20 · 28 `lines`, 28 `audio.expression`), one reply at a time:
 * - A voiced turn (`done.voice`): each piece's face when it starts playing; a null face keeps the one before. `done`'s
 *   own face shows only while no piece has shown one yet (it is the first sentence's).
 * - Otherwise, or a voiced turn whose voice never came: the face of the sentence the dialogue box is typing (`typed`),
 *   starting with the one it is on when `done` arrives.
 * - No usable `lines` (an old server) and no piece faces: `done`'s one face, as before.
 * Every face goes through `show` (the expression director: its holds and the talking follow-through decide how long).
 */
export class ReplyFaces {
  private turn: Turn | null = null
  private progress = { key: '', letters: 0 }

  /** `now`: the clock the face lifetimes are judged on (the expression director's is `performance.now`). */
  private readonly now: () => number
  constructor(now: () => number = () => performance.now()) { this.now = now }

  begin(show: Turn['show']): ReplyFaceTurn {
    const turn: Turn = { show, last: null, plan: null, applied: -1, aliveAt: this.now(), byVoice: false, pieceShown: false, voiceGone: false }
    this.turn = turn
    const live = () => this.turn === turn
    return {
      piece: audio => {
        if (!live() || !audio.expression) return
        turn.pieceShown = true
        this.show(turn, audio.expression)
      },
      voiceEnded: pieces => {
        if (!live() || pieces > 0 || turn.voiceGone) return
        turn.voiceGone = true
        // Asked and paid for but nothing came: the sentences follow the typing instead.
        if (turn.byVoice) { turn.byVoice = false; this.follow(turn) }
      },
      done: result => {
        if (!live()) return
        turn.text = result.content
        turn.key = result.requestId ? `${result.requestId}:reply` : undefined
        turn.plan = lineFacePlan(result.content, result.lines)
        turn.byVoice = result.voice === true && !turn.voiceGone
        if (turn.pieceShown) return
        if (turn.plan && turn.key && !turn.byVoice) this.follow(turn)
        else if (result.expression) this.show(turn, result.expression)
      },
    }
  }

  /**
   * The dialogue box: `letters` (not counting spaces) of line `key` are on screen.
   * A text reply's face follows her typing (expression-scheduler.ts `followTalk`): it fades `SPEECH_AFTER_TALK_MS` after the
   * typing stops. A multi-page reply stops typing while the page is read (call-dialogue.ts `dialogueHold`), longer than
   * that, so the face has faded when the next page starts: the same face is shown again then, not skipped as «unchanged».
   */
  typed = (key: string, letters: number) => {
    const turn = this.turn
    const at = this.now()
    this.progress = { key, letters }
    if (!turn || turn.byVoice || turn.key !== key) return
    const faded = turn.last !== null && at - turn.aliveAt >= SPEECH_AFTER_TALK_MS
    turn.aliveAt = at
    if (turn.applied >= 0) this.step(turn, letters, faded)
    else if (faded) this.show(turn, turn.last!, true)
  }

  private follow(turn: Turn) {
    if (!turn.plan || !turn.key) return
    this.step(turn, this.progress.key === turn.key ? this.progress.letters : 0)
  }

  private step(turn: Turn, letters: number, faded = false) {
    const { line, face } = nextLineFace(turn.plan!, turn.applied, letters)
    turn.applied = line
    // A face that has faded comes back whichever sentence it is on (the same face again, or the one before when this sentence has none).
    const shown = face ?? (faded ? turn.last : null)
    if (shown) this.show(turn, shown, faded)
  }

  private show(turn: Turn, face: ExpressionRef, again = false) {
    if (!again && sameFace(face, turn.last)) return
    turn.last = face
    turn.aliveAt = this.now()
    turn.show(face, turn.text)
  }
}
