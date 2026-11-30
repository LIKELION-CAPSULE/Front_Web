import { CAPSULE_HORIZONTAL_VIEWBOX } from '../../../shared/design/brand-logo.ts'
import { BRAND_CAPSULE_COLORS } from '../../../shared/three/capsule-shape.ts'

/**
 * The pictures painted on the bankbook's faces (canvas 2D, used as three.js textures): the official CAPSULE lockup
 * on the cover, and the inside page with the lockup, the nickname and the balance. Colours come from the design
 * tokens on the page (read at runtime), the capsule's lavender from the canonical capsule; nothing new.
 */

export type BankbookPalette = {
  /** Paper and light ink. */
  ink: string
  canvas: string
  accent: string
  primary: string
  primaryActive: string
  primarySoft: string
  roof: string
  /** The capsule's two halves (logo v2): the cover gradient's top. */
  capsuleLight: string
  capsuleTint: string
  font: string
}

const TOKEN_FALLBACK = {
  ink: 'white',
  canvas: 'black',
  accent: 'lavender',
  primary: 'blueviolet',
  primaryActive: 'indigo',
  primarySoft: 'black',
  roof: 'darkslateblue',
}

/** The design tokens the bankbook uses, as the page resolves them. */
export function readBankbookPalette(element: Element): BankbookPalette {
  const style = getComputedStyle(element)
  const token = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback
  return {
    ink: token('--color-ink', TOKEN_FALLBACK.ink),
    canvas: token('--color-canvas', TOKEN_FALLBACK.canvas),
    accent: token('--color-text-accent', TOKEN_FALLBACK.accent),
    primary: token('--color-primary', TOKEN_FALLBACK.primary),
    primaryActive: token('--color-primary-active', TOKEN_FALLBACK.primaryActive),
    primarySoft: token('--color-primary-soft', TOKEN_FALLBACK.primarySoft),
    roof: token('--color-dialog-roof', TOKEN_FALLBACK.roof),
    capsuleLight: BRAND_CAPSULE_COLORS.lightHalf,
    capsuleTint: BRAND_CAPSULE_COLORS.tintHalf,
    font: token('--font-sans', 'sans-serif'),
  }
}

let probe: CanvasRenderingContext2D | null = null
const parsed = new Map<string, [number, number, number]>()

/** Any CSS colour → [r, g, b] in 0–1 (sRGB), through the canvas's own colour parser. */
export function rgbOf(color: string): [number, number, number] {
  const known = parsed.get(color)
  if (known) return known
  probe ??= document.createElement('canvas').getContext('2d')
  if (!probe) return [1, 1, 1]
  probe.fillStyle = '#000000'
  probe.fillStyle = color
  const value = String(probe.fillStyle)
  let rgb: [number, number, number]
  if (value.startsWith('#')) {
    const hex = Number.parseInt(value.slice(1, 7), 16)
    rgb = [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]
  } else {
    const parts = value.match(/[\d.]+/g)?.map(Number) ?? [255, 255, 255]
    rgb = [(parts[0] ?? 255) / 255, (parts[1] ?? 255) / 255, (parts[2] ?? 255) / 255]
  }
  parsed.set(color, rgb)
  return rgb
}

/**
 * The logo SVGs carry only a viewBox; some engines (Firefox) will not draw such an image on a canvas. The size is
 * written onto the root before it is loaded.
 */
export async function loadLogo(url: string, width: number): Promise<HTMLImageElement> {
  const height = Math.round((width * CAPSULE_HORIZONTAL_VIEWBOX.height) / CAPSULE_HORIZONTAL_VIEWBOX.width)
  const text = await (await fetch(url)).text()
  const sized = text.replace('<svg ', `<svg width="${width}" height="${height}" `)
  const blob = URL.createObjectURL(new Blob([sized], { type: 'image/svg+xml' }))
  try {
    const image = new Image(width, height)
    image.src = blob
    await image.decode()
    return image
  } finally {
    URL.revokeObjectURL(blob)
  }
}

/**
 * `amount` of colour `a` over `b` ('transparent': `a` at that alpha), as an rgb() string. Computed here rather than
 * with CSS color-mix(), which not every engine accepts as a canvas fill.
 */
function mix(a: string, b: string, amount: number): string {
  const [ar, ag, ab] = rgbOf(a)
  const byte = (value: number) => Math.round(value * 255)
  if (b === 'transparent') return `rgba(${byte(ar)}, ${byte(ag)}, ${byte(ab)}, ${amount})`
  const [br, bg, bb] = rgbOf(b)
  const blend = (x: number, y: number) => byte(x * amount + y * (1 - amount))
  return `rgb(${blend(ar, br)}, ${blend(ag, bg)}, ${blend(ab, bb)})`
}

/** Inside page canvas size (the page is 3.2 × 1.7 units). */
export const PAGE_CANVAS = { width: 1600, height: 850 } as const
/** Cover logo canvas (same proportions as the page). */
export const COVER_CANVAS = { width: 1600, height: 850 } as const

/** The cover's lockup and title, white on transparent: the shader lays it over the gradient. */
export function paintCover(canvas: HTMLCanvasElement, palette: BankbookPalette, logo: HTMLImageElement | null) {
  canvas.width = COVER_CANVAS.width
  canvas.height = COVER_CANVAS.height
  const context = canvas.getContext('2d')
  if (!context) return
  context.clearRect(0, 0, canvas.width, canvas.height)
  if (logo) context.drawImage(logo, 92, 88, logo.width, logo.height)
  context.fillStyle = palette.ink
  context.globalAlpha = 0.82
  context.font = `600 52px ${palette.font}`
  context.textBaseline = 'alphabetic'
  context.fillText('크레딧 통장', 96, canvas.height - 100)
  context.globalAlpha = 1
}

export type PageState = {
  nickname: string
  /** Letters of the nickname written so far. */
  letters: number
  /** The caret after the last letter while writing. */
  caret: boolean
  /** The balance as counted so far; null hides the figure. */
  balance: number | null
}

const NUMBER = new Intl.NumberFormat('ko-KR')

/**
 * The inside page: soft lavender paper with faint ledger rules; the lockup and 「크레딧 통장」 on top, the nickname
 * (written letter by letter) and the balance (counted up) below. Redrawn while either changes.
 */
export function paintPage(canvas: HTMLCanvasElement, palette: BankbookPalette, logo: HTMLImageElement | null, state: PageState) {
  if (canvas.width !== PAGE_CANVAS.width) canvas.width = PAGE_CANVAS.width
  if (canvas.height !== PAGE_CANVAS.height) canvas.height = PAGE_CANVAS.height
  const context = canvas.getContext('2d')
  if (!context) return
  const { width, height } = canvas

  // Paper: lavender-tinted ink, a little darker toward the bottom and the edges (so it never glares on the dark page).
  const paper = context.createLinearGradient(0, 0, 0, height)
  paper.addColorStop(0, mix(palette.ink, palette.accent, 0.78))
  paper.addColorStop(1, mix(palette.ink, palette.accent, 0.56))
  context.fillStyle = paper
  context.fillRect(0, 0, width, height)
  const edge = context.createRadialGradient(width * 0.42, height * 0.38, height * 0.2, width * 0.5, height * 0.5, width * 0.62)
  edge.addColorStop(0, 'rgba(0, 0, 0, 0)')
  edge.addColorStop(1, mix(palette.primarySoft, 'transparent', 0.22))
  context.fillStyle = edge
  context.fillRect(0, 0, width, height)

  // Ledger rules.
  context.strokeStyle = mix(palette.primary, 'transparent', 0.14)
  context.lineWidth = 2
  for (let y = 476; y < height - 40; y += 92) {
    context.beginPath()
    context.moveTo(92, y)
    context.lineTo(width - 92, y)
    context.stroke()
  }

  if (logo) context.drawImage(logo, 92, 78, logo.width, logo.height)
  context.textBaseline = 'alphabetic'
  context.textAlign = 'right'
  context.fillStyle = palette.primaryActive
  context.font = `600 50px ${palette.font}`
  context.fillText('크레딧 통장', width - 96, 136)

  // The owner.
  context.textAlign = 'left'
  context.fillStyle = mix(palette.primaryActive, 'transparent', 0.8)
  context.font = `500 42px ${palette.font}`
  context.fillText('이름', 96, 296)
  const letters = Array.from(state.nickname.trim()).slice(0, state.letters).join('')
  context.fillStyle = palette.primarySoft
  context.font = `700 100px ${palette.font}`
  context.fillText(letters, 96, 408)
  const end = 96 + context.measureText(letters).width
  if (state.caret) {
    context.fillStyle = palette.primary
    context.fillRect(end + 10, 324, 8, 98)
  } else if (letters) {
    context.fillStyle = mix(palette.primaryActive, 'transparent', 0.8)
    context.font = `600 64px ${palette.font}`
    context.fillText(' 님', end, 408)
  }

  // The balance.
  context.fillStyle = mix(palette.primaryActive, 'transparent', 0.8)
  context.font = `500 42px ${palette.font}`
  context.fillText('보유 크레딧', 96, 656)
  if (state.balance !== null) {
    const unit = '크레딧'
    context.font = `600 58px ${palette.font}`
    const unitWidth = context.measureText(unit).width
    context.textAlign = 'right'
    context.fillStyle = palette.primaryActive
    context.fillText(unit, width - 96, 760)
    context.font = `800 156px ${palette.font}`
    context.fillStyle = palette.primarySoft
    context.fillText(NUMBER.format(state.balance), width - 96 - unitWidth - 20, 760)
    context.textAlign = 'left'
  }
}
