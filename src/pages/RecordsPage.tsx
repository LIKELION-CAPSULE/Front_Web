import { AppPanel } from '@/shared/ui/AppPanel'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useDemo } from '@/features/demo/demo-context'
import { useBackend } from '@/features/backend/backend-context'
import type { StudyRecord } from '@/features/demo/types'
import { availableMates, launchMateId } from '@/features/mates/catalog'
import { useMyMates } from '@/features/mates/use-my-mates'
import { usePrefetchRecords, useRecordsData } from '@/features/records/use-records-data'
import { RecordsPeriodTabs } from '@/features/records/RecordsPeriodTabs'
import { dayListRecords, isDayRecord, recordsSummary, type RecordsMate } from '@/features/records/records-source'
import { sampleMates, sampleRange, tourSampleRecords, wantsTourSample } from '@/features/records/tour-sample-records'
import { useConnectionList } from '@/features/backend/use-connection-list'
import { DayListMore } from '@/features/records/DayListMore'
import { mateAvatar } from '@/features/mates/artwork'
import { mateHandwriting } from '@/features/mates/catalog'
import { MateCommentBubble } from '@/features/records/MateCommentBubble'
import { collectRecordsFacts, mateCommentFromFacts, voiceFor } from '@/features/records/mate-comment'
import { CameraLabel, CapsuleDayDetail, DayRemainderRow, RecordConnectionRow } from '@/features/records/RecordConnectionRow'
import { defaultCapsuleDay, selectCapsuleDay } from '@/features/records/capsule-calendar'
import { connectionDayKey } from '@/features/records/connection-day'
import { CapsuleBoard } from '@/features/records/capsule-board/CapsuleBoard'
import { RecordsEmptyJar } from '@/features/records/empty-jar/RecordsEmptyJar'
import { ContributionGrid, ContributionLegend } from '@/features/records/ContributionGrid'
import { BoardViewSwitch } from '@/features/records/BoardViewSwitch'
import { SatinBackdrop } from '@/features/records/satin-backdrop/SatinBackdrop'
import { RecordsSkeletonBody } from '@/features/reports/components/RecordsSkeleton'
import { buildCapsuleBoard, offsetContaining } from '@/features/records/capsule-board/capsule-board-layout'
import {
  boardViewSlot,
  defaultBoardView,
  readStoredBoardViews,
  storeBoardViews,
  type StoredBoardViews,
  supportsWebGL,
  yearColumnsFor,
  type BoardEmphasisControl,
  type BoardView,
} from '@/features/records/capsule-board/capsule-board-view'
import type { BoardBenchmark } from '@/features/records/capsule-board/capsule-board-scene'
import { capsuleFromStudyRecord } from '@/features/mates/capsule-jar/capsule-jar-data'
import type { CapsuleKeepsake } from '@/features/mates/capsule-jar/capsule-moments'
import { CapsuleRecordCard } from '@/features/mates/capsule-jar/CapsuleRecordCard'
import {
  getRecordRange,
  recordPeriods,
  type RecordPeriod,
} from '@/features/reports/record-period'
import { parseRecordsParams } from '@/features/reports/records-view-utils'
import { Button, ButtonLink } from '@/shared/ui/Button'
import { Icon, type IconName } from '@/shared/ui/Icon'
import { DAY_START_MS, duration } from '@/shared/lib/format'
import '@/features/auth/login-backgrounds/desktop/desktop.css'
import '@/features/mates/mates.css'
import '@/features/reports/records-window.css'
import '@/features/records/tour-sample.css'

/* The server's day (38) begins at `DAY_START_HOUR` Seoul time (format.ts): "today" is the day that began at the last one,
 * so the ranges are read from `now - DAY_START_MS`. */
/** 38 has no keepsakes (they need every connection of a mate): the board shows none. */
const NO_KEEPSAKES: ReadonlyMap<string, CapsuleKeepsake> = new Map()

function isReviewRecordsLoading(): boolean {
  return (
    import.meta.env.DEV &&
    typeof document !== 'undefined' &&
    document.documentElement.dataset.reviewScenario === 'records-loading'
  )
}

/** Development only: the board's frame-rate probe for measurements (`window.__capsuleBoard.benchmark(ms)`). */
const exposeBoardBenchmark = import.meta.env.DEV
  ? (controller: { benchmark: (durationMs: number) => Promise<BoardBenchmark> } | null) => {
      const target = window as unknown as { __capsuleBoard?: unknown }
      if (controller) target.__capsuleBoard = controller
      else delete target.__capsuleBoard
    }
  : undefined

function RecordsWindowFrame({
  loadingScreen,
  children,
}: {
  loadingScreen?: 'records'
  children: React.ReactNode
}) {
  return (
    <>
      <SatinBackdrop />
      <AppPanel title="함께한 기록" hideTitle className="records-window" loadingScreen={loadingScreen} bodyClassName="records-window-body">
        {children}
      </AppPanel>
    </>
  )
}

/** Block title: a small icon and the title, the same in every block (내 메이트 `BlockLabel`). */
function BlockTitle({ id, icon, children }: { id?: string; icon: IconName; children: React.ReactNode }) {
  return (
    <h2 id={id} className="records-block-title">
      <span className="records-block-title-icon" aria-hidden="true">
        <Icon name={icon} size={14} />
      </span>
      {children}
    </h2>
  )
}

export default function RecordsPage() {
  const { state } = useDemo()
  const { home, status } = useBackend()
  const [searchParams, setSearchParams] = useSearchParams()
  const [now] = useState(Date.now)
  const [selectedCellKey, setSelectedCellKey] = useState<string | null>(null)
  /** Record card opened from a board day (that day's connections, newest first). */
  const [dayCard, setDayCard] = useState<{ key: string; index: number; phase: 'open' | 'closing' } | null>(null)
  const dayCardReturnFocus = useRef<HTMLElement | null>(null)
  // Board: 2D (the contribution grid) / 2.5D (the viewer's last choice, else 2D), stage width, WebGL.
  const [boardViews, setBoardViews] = useState<StoredBoardViews>(readStoredBoardViews)
  const [stageWidth, setStageWidth] = useState(0)
  const [boardFallback, setBoardFallback] = useState(() => !supportsWebGL())
  // The empty page's capsule hops when 「메이트 만나러 가기」 is pointed at or focused.
  const [emptyHop, setEmptyHop] = useState(0)
  const hopEmptyCapsule = useCallback(() => setEmptyHop((count) => count + 1), [])
  const emphasisControl = useRef<BoardEmphasisControl | null>(null)
  const onEmphasisControl = useCallback((control: BoardEmphasisControl | null) => {
    emphasisControl.current = control
  }, [])

  const { period, offset, mate: selectedMateId } = parseRecordsParams(searchParams)
  // 2D / 2.5D per period: week and month share the viewer's choice, the year keeps its own (2D until chosen).
  const boardView = defaultBoardView(boardViews, period)
  // The contribution grid: the 2D view, and the board wherever WebGL is missing.
  const showGrid = boardView === '2d' || boardFallback
  const range = useMemo(() => getRecordRange(period, now - DAY_START_MS, offset), [period, now, offset])
  const prevRange = useMemo(() => getRecordRange(period, now - DAY_START_MS, offset - 1), [period, now, offset])
  const canShiftPrev = prevRange.startDay !== range.startDay
  const canShiftNext = offset < 0

  const catalogMates = useMemo(() => availableMates(home), [home])

  // Mates met at least once (37), in the server's order (most recent first): the filter chips. Each keeps its server
  // id(s) for the reads of 38 (one persona can have two).
  const myMates = useMyMates()
  const realMates = useMemo<RecordsMate[] | null>(() => {
    if (!myMates.data) return null
    return catalogMates
      .filter((mate) => myMates.byMate.has(mate.id))
      .sort((a, b) => (myMates.byMate.get(b.id)?.lastConnectedAt ?? 0) - (myMates.byMate.get(a.id)?.lastConnectedAt ?? 0))
      .map((mate) => ({ id: mate.id, characterId: mate.characterId, name: mate.name, serverIds: myMates.byMate.get(mate.id)!.serverIds }))
  }, [catalogMates, myMates.byMate, myMates.data])

  const realActiveMate =
    selectedMateId && realMates && realMates.length >= 2
      ? realMates.find((m) => m.id === selectedMateId) ?? null
      : null

  // 38 for the range and the filter (records-source.ts: day records from the buckets, the newest connections real).
  const realData = useRecordsData(range, realMates, realActiveMate)
  const loading =
    status === 'loading' || (myMates.status === 'loading' && !myMates.data) || (realData.status === 'loading' && !realData.data) ||
    isReviewRecordsLoading()
  const failed = myMates.status === 'error' && !myMates.data ? myMates : realData.status === 'error' && !realData.data ? realData : null

  // The service tour's 「내 기록」 step (`?tour=records`) on an account with nothing to show (no mate met, or no
  // connection in this range): example records instead, marked 「예시」 (tour-sample-records.ts). Built here from the
  // range and the clock — never read, written or kept in the server-data cache — and gone with the tour.
  const realEmpty = !realMates?.length || !realData.data || realData.data.totals.connectionCount === 0
  const sampleWanted = wantsTourSample({
    tour: searchParams.get('tour'),
    settled: !loading && !failed && realData.status === 'ready' && realData.current,
    empty: realEmpty,
  })
  const sample = useMemo(() => {
    if (!sampleWanted) return null
    const mates = sampleMates(catalogMates)
    if (!mates.length) return null
    const data = tourSampleRecords(sampleRange(range, canShiftPrev ? prevRange : null), mates, now)
    return data.totals.connectionCount > 0 ? { mates, data } : null
  }, [sampleWanted, catalogMates, range, prevRange, canShiftPrev, now])
  const connectedMates = sample ? sample.mates : realMates
  const activeMate = sample ? null : realActiveMate
  const data = sample ? { ...realData, status: 'ready' as const, data: sample.data, dataKey: realData.dataKey ?? '', error: null, current: true } : realData

  const mateNameByCharId = useMemo(() => {
    const map = new Map<string, string>()
    for (const m of catalogMates) map.set(m.characterId, m.name)
    for (const m of connectedMates ?? []) map.set(m.characterId, m.name)
    return map
  }, [catalogMates, connectedMates])
  // Once this view shows, the ones most likely next are read ahead while idle (use-records-data.ts): the period before,
  // and the other periods around the same days (as `switchPeriod` would open them).
  const prefetchRanges = useMemo(() => {
    const anchor = range.today >= range.startDay && range.today <= range.endDay ? range.today : range.startDay
    const others = recordPeriods
      .filter((item) => item.id !== period)
      .map((item) => getRecordRange(item.id, now - DAY_START_MS, Math.min(0, offsetContaining(item.id, anchor, range.today))))
    return canShiftPrev ? [prevRange, ...others] : others
  }, [canShiftPrev, now, period, prevRange, range])
  usePrefetchRecords(prefetchRanges, realMates, realActiveMate, !sample && realData.status === 'ready' && realData.current)
  // The data on screen is another range or filter's (the next one is loading, or failed): its screen stays, dimmed and
  // inert, without its sums, under 「불러오는 중」 or 「불러오지 못했어요 · 다시 시도」 (use-records-data.ts `current`).
  const stale = Boolean(data.data) && !data.current
  const staleFailed = stale && data.status === 'error'
  // The board keeps the range and mate of the data it draws.
  const shownRange = data.data?.range ?? range
  const shownMate = data.data
    ? data.data.mateId === null ? null : (connectedMates?.find((m) => m.id === data.data?.mateId) ?? null)
    : activeMate

  const updateParams = useCallback(
    (patch: { period?: RecordPeriod; offset?: number; mate?: string | null }) => {
      const next = new URLSearchParams(searchParams)
      const nextPeriod = patch.period ?? period
      const nextOffset = patch.offset !== undefined ? patch.offset : offset
      const nextMate = patch.mate !== undefined ? patch.mate : selectedMateId

      next.set('period', nextPeriod)
      if (nextOffset === 0) next.delete('offset')
      else next.set('offset', String(nextOffset))

      if (!nextMate || nextMate === 'all') next.delete('mate')
      else next.set('mate', nextMate)

      setSelectedCellKey(null)
      setDayCard(null)
      setSearchParams(next)
    },
    [offset, period, searchParams, selectedMateId, setSearchParams],
  )

  /** Another period around the same days (so the board can morph): the new range contains today or this start. */
  const switchPeriod = (nextPeriod: RecordPeriod) => {
    const anchor = range.today >= range.startDay && range.today <= range.endDay ? range.today : range.startDay
    updateParams({ period: nextPeriod, offset: Math.min(0, offsetContaining(nextPeriod, anchor, range.today)) })
  }

  const periodRecords = useMemo(() => data.data?.records ?? [], [data.data])
  const keepsakes = NO_KEEPSAKES

  const isCurrentPeriod = offset === 0
  const summary = data.data ? recordsSummary(data.data.totals, data.data.matesInRange) : null
  /** A number of the summary — only for the data of this range and filter. */
  const stat = (text: string) => (stale ? '—' : text)

  // The board: mate colours with 「전체」 (mate by mate in a column), the chosen mate's time-band tints otherwise.
  const yearColumns = yearColumnsFor(stageWidth || 1200)
  // Records are already launch mates only (records-source.ts `loadRecordsScope`); unknown ids keep their own key.
  const mateIdOf = useCallback(
    (record: StudyRecord, name?: string) =>
      launchMateId({ id: record.characterIds[0], name: name ?? record.characterName ?? record.serverReport?.mate?.name }, connectedMates ?? []),
    [connectedMates],
  )
  const board = useMemo(
    () =>
      buildCapsuleBoard(periodRecords, shownRange, {
        keepsakes,
        mateOf: (record: StudyRecord) => mateIdOf(record) ?? (record.characterIds[0] || 'unknown'),
        mateOrder: (connectedMates ?? []).map((mate) => mate.id),
        mateNames: new Map((connectedMates ?? []).map((mate) => [mate.id, mate.name])),
        colorMode: shownMate ? 'band' : 'mate',
        yearColumns,
        connectionCounts: data.data?.connectionCounts,
        shortDays: data.data?.shortDays,
      }),
    [shownMate, connectedMates, keepsakes, mateIdOf, periodRecords, shownRange, yearColumns, data.data?.connectionCounts, data.data?.shortDays],
  )
  const capsuleCalendar = board.calendar

  const activeDay =
    (selectedCellKey ? capsuleCalendar.days.find((d) => d.key === selectedCellKey && !d.isFuture) : undefined) ??
    defaultCapsuleDay(capsuleCalendar.days)
  const days38 = activeDay ? selectCapsuleDay(periodRecords, activeDay) : null
  // The year's 2.5D picks months (each opens its month); its days list stays folded.
  const yearMonths = board.mode === 'year' && !showGrid

  // 54 (2026-12-01): every connection of the selected day, page by page, for the mates the board shows — instead of 38's
  // newest five and a 「그 밖의 연결 합계」 row. While it is read the 38 rows stay (dimmed); when it fails or lists none
  // they simply stay (records-source.ts `dayListRecords`). The day's head and sums stay 38's.
  const dayServerIds = useMemo(
    // The tour's example mates have no connections on the server: nothing is read for them.
    () => (sample ? [] : (shownMate ? [shownMate] : connectedMates ?? [])).flatMap((mate) => mate.serverIds),
    [sample, shownMate, connectedMates],
  )
  const dayList = useConnectionList(
    activeDay && activeDay.sessions > 0 && !yearMonths && dayServerIds.length > 0 ? { serverIds: dayServerIds, date: activeDay.key } : null,
  )
  const dayListLoading = Boolean(activeDay && activeDay.sessions > 0 && !yearMonths && dayServerIds.length > 0) && dayList.status === 'loading'
  const selectedDay = days38
    ? {
        ...days38,
        records: dayListRecords(
          { key: days38.day.key, records: days38.records },
          dayList.status === 'ready' ? dayList.items : null,
          (serverId) => connectedMates?.find((mate) => mate.serverIds.includes(serverId)),
          dayList.done,
        ),
      }
    : null
  const dayListShown = Boolean(days38 && selectedDay && selectedDay.records !== days38.records)
  const mateNameOf = (record: (typeof periodRecords)[number]) =>
    mateNameByCharId.get(record.characterIds[0] ?? '') ?? record.serverReport?.mate?.name

  // ── Record card of a board day ──
  const openDayCard = (key: string) => {
    const active = document.activeElement
    dayCardReturnFocus.current = active instanceof HTMLElement && active !== document.body ? active : null
    setDayCard({ key, index: 0, phase: 'open' })
  }
  const closeDayCard = useCallback(() => {
    setDayCard((current) => (current && current.phase === 'open' ? { ...current, phase: 'closing' } : current))
  }, [])
  useEffect(() => {
    if (dayCard?.phase !== 'closing') return
    const timer = window.setTimeout(() => {
      setDayCard(null)
      dayCardReturnFocus.current?.focus({ preventScroll: true })
      dayCardReturnFocus.current = null
    }, 240)
    return () => window.clearTimeout(timer)
  }, [dayCard?.phase])
  // Only real connections open a record card (a day record has no time of day or connection record behind it).
  const dayCardRecords = dayCard && selectedDay?.day.key === dayCard.key ? selectedDay.records.filter((record) => !isDayRecord(record)) : []
  const dayCardRecord = dayCard ? dayCardRecords[Math.min(dayCard.index, dayCardRecords.length - 1)] : undefined
  const dayCardCapsule = dayCardRecord ? capsuleFromStudyRecord(dayCardRecord) : null
  const dayCardMateId = dayCardRecord
    ? mateIdOf(dayCardRecord, mateNameOf(dayCardRecord))
    : undefined
  // The same keepsakes as the mate's capsules in 내 메이트: milestones of all that mate's connections.
  const dayCardKeepsake = dayCardCapsule ? keepsakes.get(dayCardCapsule.id)?.hours : undefined
  const dayCardView = dayCard && dayCardRecord && dayCardCapsule && (
    <CapsuleRecordCard
      key={dayCard.key}
      capsule={dayCardCapsule}
      mateName={mateNameOf(dayCardRecord) ?? '메이트'}
      mateId={dayCardMateId}
      keepsakeHours={dayCardKeepsake}
      placement="center"
      phase={dayCard.phase}
      animated
      frame="viewport"
      onClose={closeDayCard}
      pager={{
        index: Math.min(dayCard.index, dayCardRecords.length - 1),
        count: dayCardRecords.length,
        onPrevious: () => setDayCard((current) => (current ? { ...current, index: Math.max(0, current.index - 1) } : current)),
        onNext: () =>
          setDayCard((current) =>
            current ? { ...current, index: Math.min(dayCardRecords.length - 1, current.index + 1) } : current,
          ),
      }}
    />
  )

  // Mate comment: the selected mate speaks; with "전체" the mate with most connections in this period (else the one
  // met most recently). It speaks only from what is certain (mate-comment.ts `collectRecordsFacts`): that mate's 38
  // sums and day buckets for this range and 37's first meeting — never a day's sum taken for one connection.
  const views = data.data?.views
  const speaker =
    activeMate ??
    (() => {
      const top = (connectedMates ?? [])
        .map((m) => ({ m, count: views?.[m.id]?.connectionCount ?? 0 }))
        .filter((entry) => entry.count > 0)
        .sort((a, b) => b.count - a.count)[0]?.m
      return top ?? connectedMates?.[0] ?? catalogMates[0] ?? null
    })()
  const speakerCatalog = speaker ? catalogMates.find((m) => m.characterId === speaker.characterId) : undefined
  const speakerMet = speaker ? myMates.byMate.get(speaker.id) : undefined
  const commentScope = !activeMate && (summary?.mates ?? 0) >= 2 ? 'all' : 'mate'
  const mateComment = speaker && data.data && !stale && !sample
    ? mateCommentFromFacts(
        collectRecordsFacts({ range, offset, view: views?.[speaker.id] ?? null, met: Boolean(speakerMet), firstMetAt: speakerMet?.firstMetAt ?? null }),
        { range, seedKey: `${state.profile.userId ?? 'guest'}|${speaker.characterId}`, voice: voiceFor(speakerCatalog?.id), scope: commentScope },
      )
    : null
  const onCommentProgress = useCallback((progress: number, finished: boolean) => {
    emphasisControl.current?.setProgress(progress, finished)
  }, [])
  const mateCommentView = speaker && mateComment && (
    <MateCommentBubble
      key={mateComment.text}
      comment={mateComment}
      mateName={speaker.name}
      avatarSrc={speakerCatalog ? mateAvatar(speakerCatalog.id, speakerCatalog.image) : undefined}
      handwriting={mateHandwriting(speakerCatalog?.id)}
      onProgress={onCommentProgress}
    />
  )

  const chooseView = (next: BoardView) => {
    const views = { ...boardViews, [boardViewSlot(period)]: next }
    setBoardViews(views)
    storeBoardViews(views)
  }

  const resetLabel =
    period === 'week' ? '이번 주로' : period === 'month' ? '이번 달로' : '올해로'

  if (loading) {
    return (
      <RecordsWindowFrame loadingScreen="records">
        <div aria-busy="true">
          <span className="sr-only" role="status">
            함께한 기록을 불러오고 있어요.
          </span>
          <RecordsSkeletonBody />
        </div>
      </RecordsWindowFrame>
    )
  }

  if (failed) {
    return (
      <RecordsWindowFrame>
        <div className="records-block records-empty-box" role="alert">
          <p className="records-empty-title">함께한 기록을 불러오지 못했어요.</p>
          <Button onClick={failed.retry}>다시 시도</Button>
        </div>
      </RecordsWindowFrame>
    )
  }

  if (!connectedMates?.length || !summary) {
    return (
      <RecordsWindowFrame>
        {mateCommentView}
        <div className="records-block records-empty-box">
          <RecordsEmptyJar hop={emptyHop} />
          <p className="records-empty-title">아직 함께한 기록이 없어요.</p>
          <p className="records-empty-sub">메이트와 연결하면 여기에 쌓여요.</p>
          <ButtonLink to="/" onPointerEnter={hopEmptyCapsule} onFocus={hopEmptyCapsule}>메이트 만나러 가기</ButtonLink>
        </div>
      </RecordsWindowFrame>
    )
  }

  // 「함께한 메이트 n명」: only for 「전체」 with two or more mates.
  const showMateCard = connectedMates.length >= 2 && !activeMate
  const showMateLegend = !shownMate && board.mates.length >= 2 && !showGrid
  const selectDay = (day: (typeof capsuleCalendar.days)[number]) => {
    setSelectedCellKey(day.key)
    // A day with listed connections opens the same record card as a capsule in 내 메이트.
    if (!sample && day.sessions > 0 && periodRecords.some((record) => !isDayRecord(record) && connectionDayKey(record) === day.key)) openDayCard(day.key)
  }

  return (
    <RecordsWindowFrame>
      <div className="records-toolbar">
        {/* One board, three views of it; the selection pill slides between them (RecordsPeriodTabs). */}
        <RecordsPeriodTabs period={period} onSelect={switchPeriod} />

        <div className="records-date-nav">
          <button
            type="button"
            className="records-nav-btn"
            aria-label="이전 기간"
            disabled={!canShiftPrev}
            data-period-prev
            title="이전 기간"
            onClick={() => updateParams({ offset: offset - 1 })}
          >
            <Icon name="chevron" size={16} className="rotate-180" />
          </button>
          <span className="records-date-range">{(sample ? sample.data.range : range).dateLabel}</span>
          <button
            type="button"
            className="records-nav-btn"
            aria-label="다음 기간"
            disabled={!canShiftNext}
            data-period-next
            title="다음 기간"
            onClick={() => updateParams({ offset: offset + 1 })}
          >
            <Icon name="chevron" size={16} />
          </button>
          {!isCurrentPeriod && (
            <button
              type="button"
              className="records-reset-btn"
              onClick={() => updateParams({ offset: 0 })}
            >
              {resetLabel}
            </button>
          )}
        </div>
      </div>

      {connectedMates.length >= 2 && (
        <nav className="records-mate-chips" aria-label="메이트 필터" data-records-mate-chips>
          <button
            type="button"
            className="records-mate-chip"
            aria-pressed={activeMate === null}
            data-records-mate="all"
            onClick={() => updateParams({ mate: null })}
          >
            전체
          </button>
          {connectedMates.map((m) => (
            <button
              key={m.id}
              type="button"
              className="records-mate-chip"
              aria-pressed={activeMate?.id === m.id}
              data-records-mate={m.id}
              onClick={() => updateParams({ mate: m.id })}
            >
              {m.name}
            </button>
          ))}
        </nav>
      )}

      {/* Another view loading: no line on screen (user request 2026-11-29) — the previous view stays, a little dimmed,
          until the new one replaces it; screen readers hear it (status, and `aria-busy` on the dimmed blocks). */}
      {sample && (
        <p className="records-sample-note" data-tour="records-sample">
          <span className="records-row-badge">예시</span>
          사용법 안내용 예시예요. 실제 기록이 아니에요.
        </p>
      )}

      {stale && !staleFailed && (
        <p className="sr-only" role="status" data-records-stale-status="loading">
          기록을 불러오고 있어요.
        </p>
      )}
      {staleFailed && (
        <div className="records-block records-stale-status" role="alert" data-records-stale-status="error">
          <p>이 기록을 불러오지 못했어요.</p>
          <Button variant="secondary" size="sm" onClick={data.retry}>
            다시 시도
          </Button>
        </div>
      )}

      {summary.sessions === 0 ? (
        <>
          {mateCommentView}
          <div className="records-block records-empty-box" data-records-stale={stale || undefined} aria-busy={(stale && !staleFailed) || undefined} inert={stale}>
            <p className="records-empty-title">이 기간에는 함께한 기록이 없어요.</p>
            <ButtonLink to="/">메이트 만나러 가기</ButtonLink>
          </div>
        </>
      ) : (
        <>
          {/* The comment and the numbers share one row so the board starts on the first screen (1280×720). */}
          <div className="records-overview" data-has-comment={Boolean(mateCommentView) || undefined} data-records-stale={stale || undefined} aria-busy={(stale && !staleFailed) || undefined} inert={stale}>
          {mateCommentView}
          <div className="records-summary-grid" data-tour="records-summary" data-cols={showMateCard ? '4' : '3'}>
            <section className="records-stat-card records-stat-card--primary">
              <BlockTitle icon="clock">{summary.primaryLabel}</BlockTitle>
              <p className="records-stat-value">{stat(duration(summary.primarySeconds))}</p>
              {!stale && summary.cameraSeconds > 0 && (
                <p className="records-stat-sub">
                  <CameraLabel /><span className="records-stat-sub-value">{duration(summary.cameraSeconds)}</span>
                </p>
              )}
            </section>
            <section className="records-stat-card">
              <BlockTitle icon="calendar">함께한 날</BlockTitle>
              <p className="records-stat-value">{stat(`${summary.activeDays}일`)}</p>
            </section>
            <section className="records-stat-card">
              <BlockTitle icon="phone">연결 횟수</BlockTitle>
              <p className="records-stat-value">{stat(`${summary.sessions}회`)}</p>
            </section>
            {showMateCard && (
              <section className="records-stat-card">
                <BlockTitle icon="user">함께한 메이트</BlockTitle>
                <p className="records-stat-value">{stat(`${summary.mates}명`)}</p>
              </section>
            )}
          </div>
          </div>

          <section
            className="records-block records-board-block"
            aria-labelledby="records-board-title"
            data-records-board
            data-records-stale={stale || undefined}
            aria-busy={(stale && !staleFailed) || undefined}
            inert={stale}
          >
            <div className="records-card-head">
              <BlockTitle id="records-board-title" icon="chart">
                함께 쌓은 시간
              </BlockTitle>
              <div className="records-board-tools">
                {showGrid && <ContributionLegend />}
                {!boardFallback && (
                  <div className="records-view-toggle" role="group" aria-label="보기 방식" data-tour="records-view">
                    {(['2d', '25d'] as const).map((value) => (
                      <button
                        key={value}
                        type="button"
                        className="records-view-toggle-btn"
                        aria-pressed={boardView === value}
                        data-board-view={value}
                        onClick={() => chooseView(value)}
                      >
                        {value === '2d' ? '2D' : '2.5D'}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
            {showMateLegend && (
              <ul className="records-board-mates" aria-label="메이트별 캡슐 색">
                {board.mates.map((mate) => {
                  const catalog = catalogMates.find((item) => item.id === mate.mateId)
                  return (
                    <li key={mate.mateId}>
                      {catalog ? (
                        <img src={mateAvatar(catalog.id, catalog.image)} alt="" width={20} height={20} />
                      ) : (
                        <span className="records-board-mate-initial" aria-hidden="true">
                          {mate.name.slice(0, 1)}
                        </span>
                      )}
                      <span className="records-board-mate-swatch" style={{ background: mate.color }} aria-hidden="true" />
                      {mate.name}
                    </li>
                  )
                })}
              </ul>
            )}
            <BoardViewSwitch
              view={showGrid ? '2d' : '25d'}
              grid={
                <ContributionGrid
                  model={board}
                  selectedKey={activeDay?.key}
                  showMates={!shownMate && board.mates.length >= 2}
                  onSelect={selectDay}
                />
              }
              board={(onReady) => (
                <CapsuleBoard
                  model={board}
                  view="25d"
                  selectedKey={activeDay?.key}
                  emphasis={mateComment?.highlight ?? null}
                  onEmphasisControl={onEmphasisControl}
                  onStageWidth={setStageWidth}
                  onFallback={() => setBoardFallback(true)}
                  onController={exposeBoardBenchmark}
                  onReady={onReady}
                  onSelectDay={selectDay}
                  onSelectMonth={(month) => {
                    const key = `${range.startDay.slice(0, 4)}-${String(month + 1).padStart(2, '0')}-01`
                    // A month that has not begun cannot be opened (the board disables it too).
                    if (key > range.today) return
                    updateParams({ period: 'month', offset: Math.min(0, offsetContaining('month', key, range.today)) })
                  }}
                />
              )}
            />
            {selectedDay && (
              // Folded away (not removed) in the year's 2.5D (it picks months, not days), with the board's morph, so the
              // block does not jump. The 2D grid picks days in the year too.
              <div className="records-day-detail-slot" data-collapsed={yearMonths || undefined} inert={yearMonths}>
                <div className="records-day-detail-slot-inner">
                  <CapsuleDayDetail
                    selection={selectedDay}
                    mateNameOf={mateNameOf}
                    busy={dayListLoading}
                    footer={
                      dayListShown ? (
                        <DayListMore
                          key={`more:${selectedDay.day.key}`}
                          hasMore={dayList.hasMore}
                          more={dayList.more}
                          added={dayList.added}
                          done={dayList.done}
                          rows={selectedDay.records.length}
                          onMore={dayList.loadMore}
                        />
                      ) : undefined
                    }
                    renderRecord={(record) =>
                      isDayRecord(record) ? (
                        <DayRemainderRow
                          record={record}
                          mateName={mateNameOf(record)}
                          alone={selectedDay.records.every((item) => isDayRecord(item))}
                        />
                      ) : (
                        <RecordConnectionRow record={record} mateName={mateNameOf(record)} sample={Boolean(sample)} />
                      )
                    }
                  />
                </div>
              </div>
            )}
            {dayCardView}
          </section>

        </>
      )}
    </RecordsWindowFrame>
  )
}
