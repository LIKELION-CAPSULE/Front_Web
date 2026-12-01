import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const css = readFileSync('src/features/mates/mate-detail.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

/** The declaration bodies of every rule whose selector mentions the hero's voice chip. */
function chipRules() {
  return [...css.matchAll(/([^{}]*\.mate-hero-voice[^{}]*)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector: selector.trim(), body }))
}

// 2026-12-01 user feedback: the gradient + violet glow + blur on the 「목소리 듣기」 chip read as AI slop. It is a flat
// translucent face with a 1px line (DESIGN_SYSTEM.md 4.2); playing is told by the line and a denser face (aria-pressed).
test('the mate detail voice chip has no gradient, glow or blur', () => {
  const rules = chipRules().filter((rule) => !rule.selector.includes('.mate-voice-error'))
  assert.ok(rules.length > 0)
  for (const { selector, body } of rules) {
    assert.doesNotMatch(body, /gradient|box-shadow|backdrop-filter/, selector)
  }
})

test('the voice chip is a 44px translucent face with a 1px line, and playing changes line and face', () => {
  const base = chipRules().find((rule) => /\.ui-button\s*$/.test(rule.selector) && rule.body.includes('border-radius'))
  assert.ok(base)
  assert.match(base.body, /border:\s*1px solid/)
  assert.match(base.body, /background:\s*color-mix\(/)
  assert.match(css, /--mate-hero-chip-height:\s*44px/)
  const playing = chipRules().find((rule) => rule.selector.includes("[aria-pressed='true']"))
  assert.ok(playing)
  assert.match(playing.body, /border-color:[^;]*--color-text-accent/)
  assert.match(playing.body, /background:\s*color-mix\(/)
})
