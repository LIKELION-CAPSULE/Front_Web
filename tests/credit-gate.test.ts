import assert from 'node:assert/strict'
import test from 'node:test'
import { CREDIT_GATE_COPY, NO_AUTO_OFF, advancedShort, creditAutoOff, voiceShort } from '../src/features/credits/credit-gate.ts'

test('voiceShort / advancedShort: 20 for a voice reply, 30 for a 고급 turn; an unknown balance refuses nothing', () => {
  assert.equal(voiceShort(19), true)
  assert.equal(voiceShort(20), false)
  assert.equal(voiceShort(0), true)
  assert.equal(voiceShort(null), false)
  assert.equal(advancedShort(29), true)
  assert.equal(advancedShort(30), false)
  assert.equal(advancedShort(null), false)
  // 고급 is judged by its own 30 even with the voice on (the voice has its own check).
  assert.equal(advancedShort(25), true)
  assert.equal(voiceShort(25), false)
})

test('copy: the notices and tooltips say what is needed and what there is now', () => {
  assert.equal(CREDIT_GATE_COPY.voiceRefused, '크레딧이 부족해서 메이트 음성을 켤 수 없어요')
  assert.equal(CREDIT_GATE_COPY.advancedRefused, '크레딧이 부족해서 고급 모드를 쓸 수 없어요')
  assert.equal(CREDIT_GATE_COPY.voiceOff, '크레딧이 부족해서 메이트 음성을 껐어요')
  assert.equal(CREDIT_GATE_COPY.advancedOff, '크레딧이 부족해서 기본 모드로 바꿨어요')
  assert.equal(CREDIT_GATE_COPY.bothOff, '크레딧이 부족해서 기본 모드로 바꾸고 메이트 음성을 껐어요')
  assert.equal(CREDIT_GATE_COPY.voiceTooltip(10), '메이트 음성은 답장마다 크레딧 20이 필요해요 (지금 10)')
  assert.equal(CREDIT_GATE_COPY.advancedTooltip(25), '고급 모드는 한 번에 크레딧 30이 필요해요 (지금 25)')
  assert.equal(CREDIT_GATE_COPY.advancedTooltip(1500), '고급 모드는 한 번에 크레딧 30이 필요해요 (지금 1,500)')
})

test('creditAutoOff: the voice goes off under 20, 고급 goes back to 기본 under 30', () => {
  assert.deepEqual(creditAutoOff({ voiceOn: true, advanced: false, balance: 19 }), { turnOffVoice: true, turnOffAdvanced: false, memory: { voice: true, advanced: false } })
  assert.equal(creditAutoOff({ voiceOn: true, advanced: false, balance: 20 }).turnOffVoice, false)
  assert.deepEqual(creditAutoOff({ voiceOn: false, advanced: true, balance: 29 }), { turnOffVoice: false, turnOffAdvanced: true, memory: { voice: false, advanced: true } })
  assert.equal(creditAutoOff({ voiceOn: false, advanced: true, balance: 30 }).turnOffAdvanced, false)
  // Between 20 and 29 with both on: only 고급 goes (the voice still has its 20).
  const both = creditAutoOff({ voiceOn: true, advanced: true, balance: 25 })
  assert.equal(both.turnOffVoice, false)
  assert.equal(both.turnOffAdvanced, true)
  // Under 20 with both on: both go.
  const none = creditAutoOff({ voiceOn: true, advanced: true, balance: 5 })
  assert.equal(none.turnOffVoice && none.turnOffAdvanced, true)
})

test('creditAutoOff: nothing on, nothing to switch off', () => {
  const result = creditAutoOff({ voiceOn: false, advanced: false, balance: 0 })
  assert.deepEqual(result, { turnOffVoice: false, turnOffAdvanced: false, memory: NO_AUTO_OFF })
})

test('creditAutoOff: no decision while the balance is unknown, and the memory is kept', () => {
  const memory = { voice: true, advanced: false }
  assert.deepEqual(creditAutoOff({ voiceOn: true, advanced: true, balance: null }, memory), { turnOffVoice: false, turnOffAdvanced: false, memory })
  assert.deepEqual(creditAutoOff({ voiceOn: true, advanced: true, balance: null }), { turnOffVoice: false, turnOffAdvanced: false, memory: NO_AUTO_OFF })
})

test('creditAutoOff: once per drop — a switch that did not take is not answered again; a rise (or the option off) clears it', () => {
  const first = creditAutoOff({ voiceOn: true, advanced: false, balance: 10 })
  assert.equal(first.turnOffVoice, true)
  // Still on and short on the next render (the switch has not shown yet): no second notice.
  const again = creditAutoOff({ voiceOn: true, advanced: false, balance: 10 }, first.memory)
  assert.equal(again.turnOffVoice, false)
  assert.deepEqual(again.memory, first.memory)
  // Balance falls further: still the same drop.
  assert.equal(creditAutoOff({ voiceOn: true, advanced: false, balance: 3 }, again.memory).turnOffVoice, false)
  // The switch took (voice off): the memory clears, so a later drop with it on is answered again.
  const off = creditAutoOff({ voiceOn: false, advanced: false, balance: 3 }, again.memory)
  assert.deepEqual(off.memory, NO_AUTO_OFF)
  assert.equal(creditAutoOff({ voiceOn: true, advanced: false, balance: 3 }, off.memory).turnOffVoice, true)
  // A rise back over the line clears it too, even with the option still on.
  const rich = creditAutoOff({ voiceOn: true, advanced: false, balance: 500 }, again.memory)
  assert.deepEqual(rich.memory, NO_AUTO_OFF)
  assert.equal(creditAutoOff({ voiceOn: true, advanced: false, balance: 10 }, rich.memory).turnOffVoice, true)
})

test('creditAutoOff: the two options keep their own memory', () => {
  const first = creditAutoOff({ voiceOn: true, advanced: true, balance: 25 })
  assert.deepEqual(first.memory, { voice: false, advanced: true })
  // Falling under 20 later: the voice goes now, 고급 (handled, and by then off) does not repeat.
  const next = creditAutoOff({ voiceOn: true, advanced: true, balance: 15 }, first.memory)
  assert.equal(next.turnOffVoice, true)
  assert.equal(next.turnOffAdvanced, false)
})
