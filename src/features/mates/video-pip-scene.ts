/**
 * 미니 모드(보기 전용): the call drawn small on a 2D canvas for Safari's video PiP window (video-pip.ts). A picture, not
 * a page: her live model (copied from the stage's WebGL canvas in the same task it was drawn), and over it the call's
 * few states — name and episode, call time, 친밀도, her latest line or what the user is saying, 「말하는 중」, whether
 * her voice is on — and, at the bottom, what the window's media buttons do here (Safari draws them as ⟲10 ⏯ ⟳10).
 */

export type VideoPipScene = {
  mateName: string
  /** 「EP.01」 (the call's world), or none. */
  episode?: string | null
  /** The call time as the call screen shows it (「00:12:34」). */
  time?: string
  /** 친밀도: the stage's name and how far inside it (0–1; null: the stage only). */
  affinity?: { stageName: string; ratio: number | null } | null
  /** Her latest line (none: no box). */
  line?: string
  /** Her reply is on its way (the box with three dots). */
  waiting?: boolean
  /** Her voice plays or her mouth moves. */
  speaking?: boolean
  /** 「메이트 음성」 on or off (the PiP window's ⏯ turns it). */
  voiceOn?: boolean
  /** The mate's color (name tag, gauge). */
  accent?: string
  /** 말하기 from the window (⟲10): its state label (「듣는 중」…) and what was heard; or a short notice. Takes her line's place. */
  talk?: { label: string; text: string; tone?: 'info' | 'error' } | null
  /** The bottom line naming the window's buttons; `talk` / `tap` false leave that button out. Absent: no line. */
  hints?: { talk: boolean; tap: boolean } | null
  /** Diagnostics: a short line in the corner (frame count), so the PiP window itself shows whether it keeps moving. */
  debug?: string
}

export type VideoPipSources = {
  room?: CanvasImageSource | null
  /** Her canvas this frame (live model) or her still. */
  mate?: { image: CanvasImageSource; width: number; height: number } | null
  font?: string
}

/**
 * Breaks a line into at most `maxLines` lines of `maxWidth`: at spaces where it can, inside a word when one is too
 * long; the last line ends with 「…」 when text is left over.
 */
export function wrapLines(text: string, maxWidth: number, measure: (value: string) => number, maxLines: number): string[] {
  const lines: string[] = []
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean)
  let current = ''
  let overflow = false
  const push = (value: string) => {
    if (lines.length >= maxLines) { overflow = true; return false }
    lines.push(value)
    return true
  }
  outer: for (const word of words) {
    const joined = current ? `${current} ${word}` : word
    if (measure(joined) <= maxWidth) { current = joined; continue }
    if (current && !push(current)) break
    current = ''
    // A word wider than a line breaks by characters.
    let piece = ''
    for (const char of word) {
      if (measure(piece + char) > maxWidth && piece) {
        if (!push(piece)) break outer
        piece = char
      } else piece += char
    }
    current = piece
  }
  if (current && !overflow) { if (!push(current)) overflow = true }
  if (overflow && lines.length) {
    let last = lines[lines.length - 1] ?? ''
    while (last && measure(`${last}…`) > maxWidth) last = [...last].slice(0, -1).join('')
    lines[lines.length - 1] = `${last.trimEnd()}…`
  }
  return lines
}

/** Source rectangle that covers a `w`×`h` box from a `sw`×`sh` picture: centered across, from `top` (0–1) down. */
export function coverCrop(sw: number, sh: number, w: number, h: number, top = 0.5) {
  const scale = Math.max(w / sw, h / sh)
  const cw = w / scale
  const ch = h / scale
  return { sx: (sw - cw) / 2, sy: (sh - ch) * top, sw: cw, sh: ch }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r)
  else ctx.rect(x, y, w, h)
}

/** One frame of the scene, in CSS pixels (`scale`: canvas pixels per CSS pixel). */
export function paintVideoPipScene(
  ctx: CanvasRenderingContext2D,
  size: { width: number; height: number; scale: number },
  scene: VideoPipScene,
  sources: VideoPipSources,
  now: number,
) {
  const { width: w, height: h, scale } = size
  const font = sources.font ?? "'Pretendard', 'Apple SD Gothic Neo', sans-serif"
  const accent = scene.accent ?? '#9878F6'
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'

  // The room, a little dimmer (as the Document PiP stage), or the call's gradient.
  const room = sources.room
  const roomSize = room && 'naturalWidth' in room ? { w: (room as HTMLImageElement).naturalWidth, h: (room as HTMLImageElement).naturalHeight } : null
  if (room && roomSize?.w && roomSize.h) {
    const crop = coverCrop(roomSize.w, roomSize.h, w, h)
    ctx.drawImage(room, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, w, h)
  } else {
    const gradient = ctx.createLinearGradient(0, 0, 0, h)
    gradient.addColorStop(0, '#2b2350'); gradient.addColorStop(1, '#6f5bb8')
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, w, h)
  }
  ctx.fillStyle = 'rgba(18, 14, 36, .18)'
  ctx.fillRect(0, 0, w, h)

  // Her: the stage canvas (landscape call tile) cropped to the portrait frame, top kept (her face stays in view).
  const mate = sources.mate
  if (mate && mate.width > 0 && mate.height > 0) {
    const crop = coverCrop(mate.width, mate.height, w, h, 0.15)
    ctx.drawImage(mate.image, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, w, h)
  }

  // Shades behind the head and the box, so the white text reads over any room.
  const top = ctx.createLinearGradient(0, 0, 0, 78)
  top.addColorStop(0, 'rgba(14, 10, 30, .62)'); top.addColorStop(1, 'rgba(14, 10, 30, 0)')
  ctx.fillStyle = top; ctx.fillRect(0, 0, w, 78)

  // Head: the green dot, her name · EP, the call time on the right.
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#3ddc84'
  ctx.beginPath(); ctx.arc(18, 22, 4, 0, Math.PI * 2); ctx.fill()
  ctx.font = `700 15px ${font}`
  ctx.fillStyle = '#fff'
  ctx.fillText(scene.mateName, 28, 22)
  const x = 28 + ctx.measureText(scene.mateName).width + 8
  if (scene.episode) {
    ctx.font = `600 11px ${font}`
    const tag = ctx.measureText(scene.episode).width + 12
    ctx.fillStyle = 'rgba(255,255,255,.2)'; roundRect(ctx, x, 13, tag, 18, 9); ctx.fill()
    ctx.fillStyle = '#fff'; ctx.fillText(scene.episode, x + 6, 22.5)
  }
  if (scene.time) {
    ctx.font = `600 13px ${font}`
    ctx.textAlign = 'right'
    ctx.fillStyle = 'rgba(255,255,255,.92)'
    ctx.fillText(scene.time, w - 14, 22)
    ctx.textAlign = 'left'
  }

  // 친밀도: stage name and a small gauge, under the name.
  if (scene.affinity) {
    ctx.font = `600 11px ${font}`
    ctx.fillStyle = 'rgba(255,255,255,.9)'
    ctx.fillText(`친밀도 · ${scene.affinity.stageName}`, 14, 45)
    const ratio = scene.affinity.ratio
    if (ratio !== null) {
      const barX = 14; const barY = 54; const barW = 104
      ctx.fillStyle = 'rgba(255,255,255,.28)'; roundRect(ctx, barX, barY, barW, 5, 2.5); ctx.fill()
      ctx.fillStyle = accent; roundRect(ctx, barX, barY, Math.max(5, barW * Math.min(1, Math.max(0, ratio))), 5, 2.5); ctx.fill()
    }
  }

  // Her voice off: says so on the right (the window's ⏯ turns it on and off).
  if (scene.voiceOn === false) {
    ctx.font = `600 11px ${font}`
    const label = '음성 꺼짐'
    const lw = ctx.measureText(label).width + 16
    ctx.fillStyle = 'rgba(14,10,30,.55)'; roundRect(ctx, w - 14 - lw, 38, lw, 20, 10); ctx.fill()
    ctx.fillStyle = '#fff'; ctx.textAlign = 'right'; ctx.fillText(label, w - 22, 48.5); ctx.textAlign = 'left'
  }

  // The buttons' line at the very bottom: Safari draws its media buttons (⟲10 ⏯ ⟳10), this says what they do here.
  const pad = 12
  let bottom = h - pad
  if (scene.hints) {
    const items: { icon: 'back' | 'play' | 'forward'; label: string }[] = []
    if (scene.hints.talk) items.push({ icon: 'back', label: '말하기' })
    items.push({ icon: 'play', label: '음성' })
    if (scene.hints.tap) items.push({ icon: 'forward', label: '쓰다듬기' })
    ctx.font = `600 11px ${font}`
    const gap = 12
    const widths = items.map(item => 16 + ctx.measureText(item.label).width)
    const total = widths.reduce((sum, value) => sum + value, 0) + gap * (items.length - 1) + 20
    const barH = 22
    const barY = h - 8 - barH
    let x = (w - total) / 2
    ctx.fillStyle = 'rgba(14,10,30,.6)'; roundRect(ctx, x, barY, total, barH, 11); ctx.fill()
    x += 10
    const cy = barY + barH / 2
    items.forEach((item, index) => {
      drawButtonIcon(ctx, item.icon, x + 6, cy, font)
      ctx.fillStyle = '#fff'; ctx.font = `600 11px ${font}`; ctx.textBaseline = 'middle'
      ctx.fillText(item.label, x + 15, cy + 0.5)
      x += widths[index]! + gap
    })
    bottom = barY - 8
  }

  // Her line (or the three dots while her reply is on its way, or what the user is saying), above the buttons' line,
  // over her shoulders, never her face.
  const boxW = w - pad * 2
  const speakingBars = (bx: number, by: number) => {
    for (let i = 0; i < 3; i++) {
      const phase = Math.sin(now / 140 + i * 1.3) * 0.5 + 0.5
      const bh = 3 + phase * 7
      ctx.fillStyle = '#fff'
      roundRect(ctx, bx + i * 4.5, by - bh / 2, 2.5, bh, 1.25); ctx.fill()
    }
  }
  ctx.textBaseline = 'middle'
  if (scene.talk) {
    // 말하기: the state on the tag, what was heard (or the notice) in the box, in the user's own color (white tag).
    ctx.font = `500 14px ${font}`
    const body = scene.talk.text || ' '
    const lines = wrapLines(body, boxW - 28, value => ctx.measureText(value).width, 2)
    const boxH = Math.max(1, lines.length) * 20 + 30
    const boxY = bottom - boxH
    ctx.fillStyle = 'rgba(30,26,46,.9)'
    roundRect(ctx, pad, boxY, boxW, boxH, 14); ctx.fill()
    ctx.font = `700 12px ${font}`
    const tagW = ctx.measureText(scene.talk.label).width + 18
    ctx.fillStyle = scene.talk.tone === 'error' ? '#e5484d' : '#fff'
    roundRect(ctx, pad + 12, boxY - 11, tagW, 22, 11); ctx.fill()
    ctx.fillStyle = scene.talk.tone === 'error' ? '#fff' : '#1e1a2e'
    ctx.fillText(scene.talk.label, pad + 21, boxY + 0.5)
    ctx.fillStyle = '#fff'; ctx.font = `500 14px ${font}`
    lines.forEach((text, index) => ctx.fillText(text, pad + 14, boxY + 26 + index * 20))
  } else if (scene.line || scene.waiting) {
    ctx.font = `500 14px ${font}`
    const lines = scene.line ? wrapLines(scene.line, boxW - 28, value => ctx.measureText(value).width, scene.hints ? 2 : 3) : []
    const bodyH = scene.line ? lines.length * 20 : 20
    const boxH = bodyH + 30
    const boxY = bottom - boxH
    ctx.fillStyle = 'rgba(255,255,255,.94)'
    roundRect(ctx, pad, boxY, boxW, boxH, 14); ctx.fill()
    // The name tag on the box's top edge, with 「말하는 중」 bars while she speaks.
    ctx.font = `700 12px ${font}`
    const nameW = ctx.measureText(scene.mateName).width + (scene.speaking ? 34 : 18)
    ctx.fillStyle = accent; roundRect(ctx, pad + 12, boxY - 11, nameW, 22, 11); ctx.fill()
    ctx.fillStyle = '#fff'; ctx.fillText(scene.mateName, pad + 21, boxY + 0.5)
    if (scene.speaking) speakingBars(pad + 12 + nameW - 22, boxY)
    ctx.fillStyle = '#1e1a2e'
    ctx.font = `500 14px ${font}`
    if (scene.line) lines.forEach((text, index) => ctx.fillText(text, pad + 14, boxY + 26 + index * 20))
    else {
      for (let i = 0; i < 3; i++) {
        const lift = Math.max(0, Math.sin(now / 180 - i * 0.9)) * 4
        ctx.fillStyle = 'rgba(30,26,46,.55)'
        ctx.beginPath(); ctx.arc(pad + 22 + i * 12, boxY + 26 - lift, 3.5, 0, Math.PI * 2); ctx.fill()
      }
    }
  } else if (scene.speaking) {
    ctx.font = `700 12px ${font}`
    const label = '말하는 중'
    const lw = ctx.measureText(label).width + 34
    ctx.fillStyle = accent; roundRect(ctx, pad, bottom - 24, lw, 24, 12); ctx.fill()
    ctx.fillStyle = '#fff'; ctx.fillText(label, pad + 10, bottom - 11.5)
    speakingBars(pad + lw - 22, bottom - 12)
  }

  if (scene.debug) {
    ctx.font = `500 9px ui-monospace, monospace`
    ctx.fillStyle = 'rgba(255,255,255,.75)'
    ctx.textAlign = 'right'
    ctx.fillText(scene.debug, w - 8, 66)
    ctx.textAlign = 'left'
  }
}

/** Safari's PiP buttons, drawn small: ⟲10 (`back`), ⏯ (`play`), ⟳10 (`forward`), centered on (cx, cy). */
function drawButtonIcon(ctx: CanvasRenderingContext2D, icon: 'back' | 'play' | 'forward', cx: number, cy: number, font: string) {
  ctx.save()
  ctx.strokeStyle = '#fff'
  ctx.fillStyle = '#fff'
  ctx.lineWidth = 1.3
  if (icon === 'play') {
    ctx.beginPath(); ctx.moveTo(cx - 5.5, cy - 4.5); ctx.lineTo(cx - 0.5, cy); ctx.lineTo(cx - 5.5, cy + 4.5); ctx.closePath(); ctx.fill()
    ctx.fillRect(cx + 1, cy - 4.5, 1.8, 9)
    ctx.fillRect(cx + 4.2, cy - 4.5, 1.8, 9)
  } else {
    // A circle open at the top with an arrowhead, 「10」 inside (back: counter-clockwise, forward: clockwise).
    const r = 6
    const back = icon === 'back'
    ctx.beginPath()
    if (back) ctx.arc(cx, cy, r, -Math.PI / 2 + 0.5, -Math.PI / 2 - 0.25 + Math.PI * 2, false)
    else ctx.arc(cx, cy, r, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.25 - Math.PI * 2, true)
    ctx.stroke()
    const tipX = cx + (back ? -1 : 1) * 1.5
    const tipY = cy - r
    ctx.beginPath()
    ctx.moveTo(tipX + (back ? -2.6 : 2.6), tipY)
    ctx.lineTo(tipX + (back ? 0.6 : -0.6), tipY - 2.6)
    ctx.lineTo(tipX + (back ? 0.6 : -0.6), tipY + 2.6)
    ctx.closePath(); ctx.fill()
    ctx.font = `700 6.5px ${font}`
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.fillText('10', cx, cy + 0.5)
  }
  ctx.restore()
}
