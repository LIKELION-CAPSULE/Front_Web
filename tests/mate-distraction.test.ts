import test from 'node:test'
import assert from 'node:assert/strict'
import { DISTRACTION_COOLDOWN_BY_TALK, DISTRACTION_EVENTS, DISTRACTION_PRIORITY, MateDistraction } from '../src/features/mates/mate-distraction.ts'
import { V2_EXPRESSIONS } from '../src/features/mate-render/expression-map.ts'

const validFaces = new Set<string>(V2_EXPRESSIONS.map(item => item.name))

test('picks the highest-priority distraction and ignores non-distraction behaviors like wave', () => {
  const distraction = new MateDistraction(() => 0)
  assert.equal(distraction.react({ mateId: 'chaerin', started: ['wave'], talk: 'sometimes', busy: false, now: 1000 }), null)

  const picked = distraction.react({ mateId: 'chaerin', started: ['yawn', 'headTurn', 'phone'], talk: 'sometimes', busy: false, now: 1000 })
  assert.ok(picked)
  assert.equal(picked.kind, 'phone')
  assert.equal(picked.event, DISTRACTION_EVENTS.phone)
  assert.ok(validFaces.has(picked.face))
  assert.ok(picked.line.length > 0)
})

test('every launch mate and unknown fallback returns valid v2 expressions and Korean focus lines for every distraction kind', () => {
  for (const mateId of ['chaerin', 'dohyun', 'unknown-mate']) {
    for (const kind of DISTRACTION_PRIORITY) {
      const distraction = new MateDistraction(() => 0)
      const reaction = distraction.react({ mateId, started: [kind], talk: 'often', busy: false, now: 10_000 })
      assert.ok(reaction, `${mateId}:${kind}`)
      assert.equal(reaction.kind, kind)
      assert.ok(validFaces.has(reaction.face), `${mateId}:${kind}:${reaction.face}`)
      assert.match(reaction.line, /[가-힣]/)
    }
  }
})

test('never repeats the same line twice in a row for the same distraction kind', () => {
  const distraction = new MateDistraction(() => 0)
  const cooldown = DISTRACTION_COOLDOWN_BY_TALK.often!
  const first = distraction.react({ mateId: 'chaerin', started: ['headTurn'], talk: 'often', busy: false, now: 0 })
  const second = distraction.react({ mateId: 'chaerin', started: ['headTurn'], talk: 'often', busy: false, now: cooldown.kindMs })
  assert.ok(first && second)
  assert.notEqual(first.line, second.line)
})

test('respects talk frequency (quiet mutes, global and per-kind cooldowns apply) and busy does not consume cooldown', () => {
  const distraction = new MateDistraction(() => 0)
  // quiet never interrupts
  assert.equal(distraction.react({ mateId: 'dohyun', started: ['headTurn'], talk: 'quiet', busy: false, now: 0 }), null)
  // busy skips without starting cooldown
  assert.equal(distraction.react({ mateId: 'dohyun', started: ['headTurn'], talk: 'sometimes', busy: true, now: 0 }), null)
  const first = distraction.react({ mateId: 'dohyun', started: ['headTurn'], talk: 'sometimes', busy: false, now: 1000 })
  assert.ok(first)

  const { globalMs, kindMs } = DISTRACTION_COOLDOWN_BY_TALK.sometimes!
  // inside global cooldown: even another kind is skipped
  assert.equal(distraction.react({ mateId: 'dohyun', started: ['drowsy'], talk: 'sometimes', busy: false, now: 1000 + globalMs - 1 }), null)
  // after global cooldown: another kind fires, same kind still waits for kindMs
  assert.equal(distraction.react({ mateId: 'dohyun', started: ['headTurn'], talk: 'sometimes', busy: false, now: 1000 + globalMs }), null)
  const other = distraction.react({ mateId: 'dohyun', started: ['drowsy'], talk: 'sometimes', busy: false, now: 1000 + globalMs })
  assert.equal(other?.kind, 'drowsy')
  // after kindMs and global cooldown: original kind fires again
  const again = distraction.react({ mateId: 'dohyun', started: ['headTurn'], talk: 'sometimes', busy: false, now: 1000 + kindMs })
  assert.equal(again?.kind, 'headTurn')

  // reset clears cooldowns immediately
  distraction.reset()
  const afterReset = distraction.react({ mateId: 'dohyun', started: ['headTurn'], talk: 'sometimes', busy: false, now: 1000 + kindMs })
  assert.equal(afterReset?.kind, 'headTurn')
})
