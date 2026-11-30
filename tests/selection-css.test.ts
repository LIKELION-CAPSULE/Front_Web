import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** Every CSS file under src/. */
function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return cssFiles(path)
    return entry.name.endsWith('.css') ? [path] : []
  })
}

// Safari paints a selection over anything whose -webkit-user-select is not `none`, and Vite's dev server does not add the
// prefix (only the build's minifier does): a lone `user-select` works in Chrome and in production but not in Safari dev.
test('every user-select in the app CSS has its -webkit-user-select pair in the same rule', () => {
  const missing: string[] = []
  for (const file of cssFiles('src')) {
    const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const [, body] of css.matchAll(/\{([^{}]*)\}/g)) {
      for (const [, value] of body.matchAll(/(?<![-\w])user-select:\s*([\w-]+)/g)) {
        if (!new RegExp(`-webkit-user-select:\\s*${value}\\b`).test(body)) missing.push(`${file}: user-select: ${value}`)
      }
    }
  }
  assert.deepEqual(missing, [])
})

test('artwork and controls opt out of selection app-wide (selection.css)', () => {
  const css = readFileSync('src/styles/selection.css', 'utf8')
  for (const part of ['img, svg, canvas, video', '-webkit-user-select: none', '-webkit-user-drag: none', '[data-selectable]']) {
    assert.ok(css.includes(part), part)
  }
})
