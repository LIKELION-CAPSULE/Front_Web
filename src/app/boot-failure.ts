/**
 * The production entry's first chunk (`@/app/bootstrap`) can fail to load: a deploy replaced it and chunk-recovery.ts
 * may not reload (it did a moment ago, sessionStorage is blocked, or the address is a call screen that puts the reload
 * off for a screen change that never comes). React and AppErrorBoundary are not there yet, so this draws the same line
 * as AppErrorBoundary — 「문제가 생겼어요」 with 「새로고침」 — with plain DOM and inline styles (the app's tokens, with
 * their values as fallback in case the stylesheet is missing too). The reload is the user's own click: never a loop.
 * Dependency-free so the tests import it directly.
 */
type BootModule = { mountApp: (root: HTMLElement) => void }
type Doc = Pick<Document, 'createElement'>

/** Mounts the app, or shows the failure line. `undefined`: chunk-recovery is already reloading the page (nothing to do). */
export function bootApp(root: HTMLElement, load: () => Promise<BootModule | undefined>, fail: (root: HTMLElement) => void = showBootFailure): Promise<void> {
  return load().then(
    module => { if (module) module.mountApp(root) },
    () => fail(root),
  )
}

const style = (element: HTMLElement, value: Partial<Record<string, string>>) => Object.assign(element.style, value)

export function showBootFailure(root: HTMLElement, doc: Doc = document, reload: () => void = () => window.location.reload()) {
  const screen = doc.createElement('main')
  screen.setAttribute('role', 'alert')
  style(screen, {
    // ÷ the wide-window zoom like CSS viewport lengths (src/shared/lib/app-zoom.ts; kept inline: no imports here).
    display: 'grid', minHeight: 'calc(100dvh / var(--app-zoom, 1))', placeContent: 'center', justifyItems: 'center', gap: '16px', padding: '32px 24px',
    background: 'var(--color-canvas, #0F0E17)', color: 'var(--color-ink, #FAFAFD)',
    fontFamily: "var(--font-sans, 'Pretendard', 'Apple SD Gothic Neo', sans-serif)", textAlign: 'center',
  })
  const message = doc.createElement('p')
  message.textContent = '문제가 생겼어요. 새로고침하면 다시 이어져요.'
  style(message, { margin: '0', fontSize: '15px', lineHeight: '1.5', color: 'var(--color-muted, #CAC9D4)' })
  const button = doc.createElement('button')
  button.type = 'button'
  button.textContent = '새로고침'
  style(button, {
    minHeight: '44px', padding: '0 20px', border: '0', borderRadius: '12px', cursor: 'pointer', font: 'inherit', fontWeight: '600',
    background: 'var(--color-primary, #7E54F6)', color: 'var(--color-on-solid, #FFFFFF)',
  })
  button.addEventListener('click', () => reload())
  screen.append(message, button)
  root.replaceChildren(screen)
}
