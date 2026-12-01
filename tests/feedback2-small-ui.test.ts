import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const recordsCss = read('../src/features/reports/records-window.css')

function rule(css: string, selector: string) {
  const start = css.indexOf(`${selector} {`)
  assert.notEqual(start, -1, `${selector} rule exists`)
  return css.slice(start, css.indexOf('}', start))
}

test('내 기록 「오늘」 chip is the word only: no dot before it', () => {
  assert.doesNotMatch(recordsCss, /\.records-day-head-today::before/)
  assert.match(rule(recordsCss, '.records-day-head-today'), /padding: 1px 9px;/)
})

test('내 기록 summary card: cells stretch to the tallest so the dividers run the full height with or without the camera line', () => {
  assert.match(rule(recordsCss, '.records-summary-grid'), /align-items: stretch;/)
  assert.match(rule(recordsCss, '.records-stat-card + .records-stat-card'), /border-left:/)
})

test('계정 설정 로그아웃 is the design system 「danger」 button, not a muted ghost', () => {
  const dialog = read('../src/features/profile/components/AccountSettingsDialog.tsx')
  assert.match(dialog, /variant="danger"[\s\S]{0,80}account-settings-logout/)
  const css = read('../src/features/profile/components/account-settings.css')
  assert.doesNotMatch(rule(css, '.account-settings-dialog .account-settings-logout'), /color:/)
})
