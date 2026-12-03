import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { callChatClosed, callChatNotice } from '../src/features/mates/call-chat-send.ts'
import { DAILY_LIMIT_COPY } from '../src/features/mates/credit-notice.ts'

const open = { sending: false, speaking: false, finishing: false, resetting: false, dailyCapped: false }

test('the call chat box sends only when nothing holds it', () => {
  assert.equal(callChatClosed(open), false)
  for (const key of Object.keys(open) as (keyof typeof open)[]) {
    assert.equal(callChatClosed({ ...open, [key]: true }), true, key)
  }
})

test('the PIP window says what the call screen says about sending', () => {
  assert.equal(callChatNotice({ credit: null, error: '', dailyCapped: false }), null)
  assert.deepEqual(callChatNotice({ credit: { key: 3, text: '크레딧이 부족해 기본 모드로 바꿨어요' }, error: '', dailyCapped: false }),
    { key: 'credit:3', text: '크레딧이 부족해 기본 모드로 바꿨어요', tone: 'info' })
  assert.deepEqual(callChatNotice({ credit: null, error: '메시지는 1~300자로 입력해 주세요.', dailyCapped: true }),
    { key: 'error:메시지는 1~300자로 입력해 주세요.', text: '메시지는 1~300자로 입력해 주세요.', tone: 'error' })
  assert.deepEqual(callChatNotice({ credit: null, error: '', dailyCapped: true }),
    { key: 'daily', text: `${DAILY_LIMIT_COPY.title}. ${DAILY_LIMIT_COPY.body}`, tone: 'info' })
})

test('the call screen and the PIP window share one send and one closed rule', () => {
  const page = readFileSync(new URL('../src/pages/ConnectionPage.tsx', import.meta.url), 'utf8')
  const pip = page.slice(page.indexOf('<ConnectionPip'))
  // The call screen's chat box and the PIP window's: the same closed rule, the same typed send and text.
  assert.match(page, /<ChatComposer[\s\S]*?sendDisabled=\{chatClosed\}/)
  assert.match(pip, /onSend: sendTyped,/)
  assert.match(pip, /sendDisabled: chatClosed,/)
  assert.match(pip, /text: draft,\s*onChange: setDraft,/)
  // No second way to send from the PIP window.
  assert.doesNotMatch(pip.slice(0, pip.indexOf('/>')), /backend\.sendMessage/)
})
