import assert from 'node:assert/strict'
import test from 'node:test'
import { pipDialogueMode, pipLineContinues, pipLineSettled, pipRevealTextHeight } from '../src/features/mates/pip-dialogue.ts'

test('a reply streaming in is the same line; anything else is a new one', () => {
  assert.equal(pipLineContinues('그래서', '그래서 내가 말했잖아.'), true)
  assert.equal(pipLineContinues('그래서 내가 말했잖아.', '그래서 내가 말했잖아.'), true)
  assert.equal(pipLineContinues('응, 천천히 해.', '그래서 내가 말했잖아.'), false)
  assert.equal(pipLineContinues('', '그래서'), false)
})

test('the line is over after the quiet time; a new line or her next reply on its way starts it again', () => {
  const base = { settled: false, fresh: false, waiting: false, speaking: false, quiet: false }
  assert.equal(pipLineSettled(base), false)
  assert.equal(pipLineSettled({ ...base, quiet: true }), true)
  // Still saying it (voice or typing): not over even after the quiet time.
  assert.equal(pipLineSettled({ ...base, quiet: true, speaking: true }), false)
  // Once over, her speaking the same line again (the call screen's next page) keeps the box open.
  assert.equal(pipLineSettled({ ...base, settled: true, speaking: true }), true)
  // A new line, her next reply on its way, or 누르고 말하기 under way put it back.
  assert.equal(pipLineSettled({ ...base, settled: true, fresh: true }), false)
  assert.equal(pipLineSettled({ ...base, settled: true, waiting: true }), false)
})

test('the box follows while she speaks, opens only for a longer line once it is over', () => {
  assert.equal(pipDialogueMode({ settled: false, overflows: true }), 'follow')
  assert.equal(pipDialogueMode({ settled: false, overflows: false }), 'follow')
  assert.equal(pipDialogueMode({ settled: true, overflows: true }), 'open')
  assert.equal(pipDialogueMode({ settled: true, overflows: false }), 'rest')
})

test('the open text height: the whole line when it fits, else whole lines that fit, never under the usual lines', () => {
  const box = { top: 240, boxBottom: 408, chrome: 30, base: 46, line: 23 }
  // Room: 408 − 240 − 30 = 138.
  assert.equal(pipRevealTextHeight({ ...box, content: 115 }), 115)
  assert.equal(pipRevealTextHeight({ ...box, content: 138 }), 138)
  // Longer: 46 + 4 lines (whole lines only), the rest scrolls.
  assert.equal(pipRevealTextHeight({ ...box, content: 184, top: 250 }), 46 + 3 * 23)
  // No room above the usual size: the usual size.
  assert.equal(pipRevealTextHeight({ ...box, content: 184, top: 380 }), 46)
  // Shorter than the usual lines: the usual lines (the box never shrinks).
  assert.equal(pipRevealTextHeight({ ...box, content: 23 }), 46)
})
