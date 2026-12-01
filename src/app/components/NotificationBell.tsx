import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { useBackend } from '@/features/backend/backend-context'
import { useDemo } from '@/features/demo/demo-context'
import { getNotifications, readNotifications } from '@/features/backend/server-api'
import {
  appendNotifications, createCountGate, markRead, NOTIFICATION_COPY, notificationPage, relativeTime, UNREAD_REFRESH_MS, unreadIds,
  type NotificationView,
} from '@/features/notifications/notifications'
import { api } from '@/shared/api/client'
import { Button } from '@/shared/ui/Button'
import { Icon } from '@/shared/ui/Icon'
import { SkeletonText } from '@/shared/ui/SkeletonLine'
import '@/features/notifications/notification-bell.css'

const PAGE_SIZE = 20
/** Body lines (0 or 1) of each placeholder row while the list loads, like the first real rows (a row may have no body). */
const NOTIFICATION_SKELETON_LINES = [1, 0, 1, 1, 0, 1] as const

type Unread = { userId: number | undefined; count: number }
/**
 * The last unread count, kept across mounts: the header mounts again with every screen (the route Suspense is keyed by
 * the address), and starting each from 0 dropped the dot until the entry read answered.
 */
let lastUnread: Unread = { userId: undefined, count: 0 }
const unreadFor = (userId: number | undefined) => (lastUnread.userId === userId ? lastUnread.count : 0)

/**
 * The header bell (43 · 44): a dot while something is unread, a drop-down list on click. Opening the list marks what it
 * shows as read (44 with their ids; 「모두 읽음」 without ids); the dots of the newly read stay for this opening. The list
 * pages with `nextBefore` as it scrolls. The unread count is read on entry, when the tab shows again and at most every
 * five minutes while it stays visible — never while hidden.
 *
 * Keyboard (UX review 8-2): opening moves the focus into the list (its close button, then Tab reaches the items); Esc or
 * the close button returns it to the bell, and tabbing out of the list closes it. A notification that goes somewhere
 * is a button with a chevron and a hover fill; one that only informs is plain text.
 */
export function NotificationBell() {
  const { status } = useBackend()
  const { state } = useDemo()
  const navigate = useNavigate()
  const userId = state.profile.loggedIn ? state.profile.userId : undefined
  const [unread, setUnreadState] = useState<Unread>(() => lastUnread)
  const setUnread = useCallback((next: Unread) => { lastUnread = next; setUnreadState(next) }, [])
  const [open, setOpen] = useState(false)
  const [list, setList] = useState<{ items: NotificationView[]; nextBefore: number | null; status: 'loading' | 'ready' | 'error'; fresh: ReadonlySet<number> }>({
    items: [], nextBefore: null, status: 'loading', fresh: new Set(),
  })
  /**
   * The first page is being marked read (opening reads what it shows). 「모두 읽음」 waits for it: shown while the list
   * loads, it would vanish a moment later once the shown items are read; afterwards it stays only for unread ones
   * further down the list.
   */
  const [autoReading, setAutoReading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  /** "Now" for the relative times, taken when the list opens. */
  const [now, setNow] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const panelId = useId()
  const count = unread.userId === userId ? unread.count : 0
  /** Out-of-order answers (43 · 44) cannot put an older unread count back. */
  const [gate] = useState(createCountGate)

  // ── Unread count ──
  useEffect(() => {
    if (status !== 'ready' || userId === undefined) return
    let alive = true
    const refresh = () => {
      const ticket = gate.next()
      getNotifications(api, { size: 1 })
        .then(dto => { const count = notificationPage(dto).unreadCount; if (alive && gate.accept(ticket)) setUnread({ userId, count }) })
        .catch(() => { /* Keep the last count; the next refresh tries again. */ })
    }
    refresh()
    const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
    document.addEventListener('visibilitychange', onVisible)
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') refresh() }, UNREAD_REFRESH_MS)
    return () => { alive = false; document.removeEventListener('visibilitychange', onVisible); window.clearInterval(timer) }
  }, [status, userId, gate, setUnread])

  // ── The list ──
  const markShownRead = useCallback(async (items: readonly NotificationView[]) => {
    const ids = unreadIds(items)
    if (!ids.length) return
    const ticket = gate.next()
    try {
      const result = await readNotifications(api, ids)
      if (typeof result?.unreadCount === 'number' && gate.accept(ticket)) setUnread({ userId, count: result.unreadCount })
      setList(current => ({ ...current, items: markRead(current.items, ids) }))
    } catch { /* They stay unread on the server; the dots stay too. */ }
  }, [userId, gate, setUnread])

  const loadFirst = useCallback(async () => {
    setList({ items: [], nextBefore: null, status: 'loading', fresh: new Set() })
    setAutoReading(true)
    const ticket = gate.next()
    try {
      const page = notificationPage(await getNotifications(api, { size: PAGE_SIZE }))
      if (gate.accept(ticket)) setUnread({ userId, count: page.unreadCount })
      setList({ items: page.items, nextBefore: page.nextBefore, status: 'ready', fresh: new Set(unreadIds(page.items)) })
      await markShownRead(page.items)
    } catch {
      setList(current => ({ ...current, status: 'error' }))
    } finally {
      setAutoReading(false)
    }
  }, [userId, gate, markShownRead, setUnread])

  const loadMore = useCallback(async () => {
    if (loadingMore || list.status !== 'ready' || list.nextBefore === null) return
    setLoadingMore(true)
    try {
      const page = notificationPage(await getNotifications(api, { before: list.nextBefore, size: PAGE_SIZE }))
      setList(current => ({
        ...current,
        items: appendNotifications(current.items, page.items),
        nextBefore: page.nextBefore,
        fresh: new Set([...current.fresh, ...unreadIds(page.items)]),
      }))
      void markShownRead(page.items)
    } catch { /* The next scroll tries again. */ }
    finally { setLoadingMore(false) }
  }, [loadingMore, list.status, list.nextBefore, markShownRead])

  async function readAll() {
    const ticket = gate.next()
    try {
      const result = await readNotifications(api)
      if (gate.accept(ticket)) setUnread({ userId, count: typeof result?.unreadCount === 'number' ? result.unreadCount : 0 })
      setList(current => ({ ...current, items: markRead(current.items) }))
      // 「모두 읽음」 disappears with nothing left unread: keep the keyboard in the panel (its close button), not on <body>.
      requestAnimationFrame(() => {
        if (!root.current?.contains(document.activeElement)) closeButton.current?.focus({ preventScroll: true })
      })
    } catch { /* Nothing changes. */ }
  }

  function toggle() {
    if (open) { setOpen(false); return }
    setOpen(true)
    setNow(Date.now())
    void loadFirst()
  }

  // Opening puts the keyboard in the list (UX review 8-2): its close button, the first stop inside it.
  useEffect(() => {
    if (!open) return
    const frame = requestAnimationFrame(() => closeButton.current?.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(frame)
  }, [open])
  function close() {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }

  // Outside click and Esc close the list; Esc returns the focus to the bell.
  useEffect(() => {
    if (!open) return
    const pointer = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); trigger.current?.focus() } }
    document.addEventListener('pointerdown', pointer)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', pointer); document.removeEventListener('keydown', key) }
  }, [open])

  if (userId === undefined) return null
  return (
    <div
      ref={root}
      className="notification-bell"
      // Tabbing out of the open list closes it (the focus has left; nothing to give back).
      onBlur={event => { if (open && event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) setOpen(false) }}
    >
      <button
        ref={trigger}
        type="button"
        className="notification-bell-button"
        aria-label={count > 0 ? `${NOTIFICATION_COPY.bell} · ${NOTIFICATION_COPY.unread(count)}` : NOTIFICATION_COPY.bell}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-haspopup="dialog"
        title={NOTIFICATION_COPY.bell}
        data-tour="notifications"
        onClick={toggle}
      >
        <Icon name="bell" size={20} />
        {count > 0 && <span className="notification-bell-dot" aria-hidden="true" />}
      </button>
      {open && (
        <div id={panelId} role="dialog" aria-label={NOTIFICATION_COPY.title} className="notification-panel" data-notification-panel>
          <div className="notification-panel-head">
            <h2 className="notification-panel-title">{NOTIFICATION_COPY.title}</h2>
            <div className="notification-panel-actions">
              {list.status !== 'loading' && !autoReading && (list.items.some(item => !item.read) || count > 0) ? (
                <button type="button" className="notification-read-all" onClick={() => void readAll()}>{NOTIFICATION_COPY.readAll}</button>
              ) : null}
              <button ref={closeButton} type="button" className="notification-close" aria-label="알림 닫기" onClick={close}>
                <Icon name="close" size={16} />
              </button>
            </div>
          </div>
          <div
            className="notification-list"
            onScroll={event => {
              const node = event.currentTarget
              if (node.scrollHeight - node.scrollTop - node.clientHeight < 80) void loadMore()
            }}
          >
            {list.status === 'loading' && (
              <>
                <span className="sr-only" role="status">알림을 불러오고 있어요.</span>
                {/* The real rows' own classes (title · one or two lines of text · time), so each is as tall as a real one. */}
                <ul className="notification-items" aria-hidden="true" aria-busy="true">
                  {NOTIFICATION_SKELETON_LINES.map((lines, index) => (
                    <li key={index}>
                      <div className="notification-item">
                        <span className="notification-item-text">
                          <span className="notification-item-title"><SkeletonText className="w-3/5" /></span>
                          {lines > 0 && <span className="notification-item-body"><SkeletonText className="w-full" /></span>}
                          <time className="notification-item-time"><SkeletonText className="w-12" /></time>
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {list.status === 'error' && (
              <div className="notification-empty" role="alert">
                <p>{NOTIFICATION_COPY.failed}</p>
                <Button size="sm" variant="secondary" onClick={() => void loadFirst()}>{NOTIFICATION_COPY.retry}</Button>
              </div>
            )}
            {list.status === 'ready' && list.items.length === 0 && (
              <div className="notification-empty">
                <p className="notification-empty-title">{NOTIFICATION_COPY.empty}</p>
              </div>
            )}
            {list.status === 'ready' && list.items.length > 0 && (
              <ul className="notification-items">
                {list.items.map(item => {
                  const isNew = list.fresh.has(item.id) || !item.read
                  const content = (
                    <span className="notification-item-text">
                      <span className="notification-item-title">
                        {isNew && <span className="notification-item-dot" aria-label={NOTIFICATION_COPY.unreadMark} role="img" />}
                        {item.title}
                      </span>
                      {item.body && <span className="notification-item-body">{item.body}</span>}
                      <time className="notification-item-time" dateTime={new Date(item.createdAt).toISOString()}>{relativeTime(item.createdAt, now)}</time>
                    </span>
                  )
                  return (
                    <li key={item.id} data-unread={isNew || undefined}>
                      {item.link ? (
                        <button type="button" className="notification-item" data-link onClick={() => { setOpen(false); navigate(item.link!) }}>
                          {content}
                          <span className="notification-item-go" aria-hidden="true"><Icon name="chevron" size={16} /></span>
                        </button>
                      ) : (
                        <div className="notification-item">{content}</div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
            {loadingMore && <p className="notification-more" role="status">{NOTIFICATION_COPY.loadingMore}</p>}
          </div>
        </div>
      )}
    </div>
  )
}

/** The bell as the route loading screen draws it (HeaderAccountPreview): the same button and the last unread dot. */
export function NotificationBellPreview() {
  const { state } = useDemo()
  const userId = state.profile.loggedIn ? state.profile.userId : undefined
  if (userId === undefined) return null
  return (
    <div className="notification-bell">
      <button type="button" tabIndex={-1} className="notification-bell-button" title={NOTIFICATION_COPY.bell}>
        <Icon name="bell" size={20} />
        {unreadFor(userId) > 0 && <span className="notification-bell-dot" aria-hidden="true" />}
      </button>
    </div>
  )
}
