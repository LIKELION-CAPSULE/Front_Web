import { AppPanel } from '@/shared/ui/AppPanel'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useBackend } from '@/features/backend/backend-context'
import { useDemo } from '@/features/demo/demo-context'
import { availableMates, selectedCatalogMate, type AvailableMate } from '@/features/mates/catalog'
import { runningMateOf } from '@/features/mates/connected-mate'
import { chaerinArtwork, mateArtwork, matePortrait } from '@/features/mates/artwork'
import { formatFirstMetDate } from '@/features/mates/my-mates-utils'
import { mostCloseFirst } from '@/features/mates/my-mates-source'
import { capsulesFromConnections, estimatedCapsuleCount, listCapsules, useMyMates } from '@/features/mates/use-my-mates'
import { useConnectionList } from '@/features/backend/use-connection-list'
import type { CapsuleListSource } from '@/features/mates/capsule-jar/CapsuleList'
import { AFFINITY_STAGE_COUNT, resolveMateFeatures } from '@/features/mates/mate-features'
import { MatePreview } from '@/features/mates/components/MatePreview'
import { MateSwitcher, type MateSwitcherItem } from '@/features/mates/components/MateSwitcher'
import { totalCapsuleSeconds } from '@/features/mates/capsule-jar/capsule-jar-data'
import { durationInMinutes } from '@/shared/lib/format'
import { capsulesForConnection } from '@/features/mates/capsule-jar/capsule-floor-layout'
import type { CapsuleJarHandle } from '@/features/mates/capsule-jar/CapsuleJar'
import { MateTimeColumn } from '@/features/mates/components/MateTimeColumn'
import { SkeletonLine } from '@/shared/ui/SkeletonLine'
import { MyMatesSkeletonBody } from '@/features/mates/components/MyMatesSkeleton'
import { PixelSnow } from '@/features/mates/pixel-snow/PixelSnow'
import { waistFraming } from '@/features/mates/my-mates-framing'
import { capsuleJarTheme } from '@/features/mates/capsule-jar/capsule-jar-theme'
import { affinityProgressView } from '@/features/mates/affinity-progress'
import { normalizeAffinityStage, notMetAffinity } from '@/features/mates/affinity-stages'
import { mateWorldsForStage, worldContentFromServer } from '@/features/mates/mate-worlds'
import { affinityRoadmap } from '@/features/mates/affinity-roadmap'
import { useMateWorldContent, WORLD_SAMPLES_ON } from '@/features/mates/use-mate-worlds'
import { useMateEpisodeChoice, usePrefetchOtherMateWorlds } from '@/features/mates/use-mate-episodes'
import { choosableWorlds, chosenWorldEpisode, episodeCode, needsEpisodePick } from '@/features/mates/world-select'
import { WorldSelectPicker } from '@/features/mates/components/WorldSelectPicker'
import type { MateWorld } from '@/features/mates/mate-worlds'
import type { StudySettlement } from '@/shared/api/types'
import { capsuleVisitKey } from '@/features/mates/capsule-jar/capsule-jar-visit'
import { useCapsuleVisit } from '@/features/mates/capsule-jar/use-capsule-visit'
import { Button, ButtonLink } from '@/shared/ui/Button'
import { CapsuleEmptyState } from '@/shared/ui/CapsuleEmptyState'
import { FeedbackMessage } from '@/shared/ui/FeedbackMessage'
import { useConnectMate } from '@/features/mates/use-connect-mate'
import { Icon } from '@/shared/ui/Icon'
import '@/features/mates/mates.css'
import '@/features/mates/my-mates.css'

/** The mate panel (big Live2D mate over the capsule floor): its own chunk; the three.js scene inside loads once it is on screen. */
const CapsuleJar = lazy(() => import('@/features/mates/capsule-jar/CapsuleJar'))

// Capsule scene preview (`?capsules=preview`): development / local dummy mode only. In production builds the
// branch is a constant `null`, so the preview is not bundled at all.
const CapsuleJarPreview = import.meta.env.DEV
  ? lazy(() => import('@/features/mates/capsule-jar/CapsuleJarPreview'))
  : null

type DevSamples = typeof import('@/features/mates/dev-samples')

/**
 * Sample affinity / world stories and preview mates: development only. `import.meta.env.DEV` is a build-time constant,
 * so in production this hook returns null and the dynamic import (and the samples) are not bundled.
 */
function useDevSamples(): DevSamples | null {
  const [samples, setSamples] = useState<DevSamples | null>(null)
  useEffect(() => {
    if (!import.meta.env.DEV) return
    let cancelled = false
    void import('@/features/mates/dev-samples').then((module) => {
      if (!cancelled) setSamples(module)
    })
    return () => {
      cancelled = true
    }
  }, [])
  return import.meta.env.DEV ? samples : null
}

function isReviewMyMatesLoading(): boolean {
  return (
    import.meta.env.DEV &&
    typeof document !== 'undefined' &&
    document.documentElement.dataset.reviewScenario === 'my-mates-loading'
  )
}

function MyMatesWindowFrame({ loadingScreen, children }: { loadingScreen?: 'my-mates'; children: React.ReactNode }) {
  return (
    <AppPanel title="내 메이트" hideTitle className="my-mates-window" loadingScreen={loadingScreen} bodyClassName="my-mates-window-body">
      {children}
    </AppPanel>
  )
}

/** The mate's v2 card still; mates without bundled stills use the server's portrait. */
function cardArtFor(mate: AvailableMate) {
  return mateArtwork(mate.id)?.card ?? matePortrait(mate.id, mate.image)
}

export default function MyMatesPage() {
  const { home, activeSummary, status, mateDetails, loadMateDetail } = useBackend()
  // 37 내 메이트: totals, affinity, the unlocks and the latest connections, by launch mate.
  const server = useMyMates()
  const { state } = useDemo()
  const [searchParams, setSearchParams] = useSearchParams()
  const [modelAttempt, setModelAttempt] = useState(0)
  const [listView, setListView] = useState(false)
  /** The first scene pours in fully; after picking another mate the pour is short. */
  const [pourKind, setPourKind] = useState<'enter' | 'switch'>('enter')
  const devSamples = useDevSamples()
  const jarRef = useRef<CapsuleJarHandle>(null)

  const features = resolveMateFeatures(import.meta.env.DEV, searchParams.get('features'))
  // Every development-only branch below starts with `import.meta.env.DEV` so production builds drop it entirely.
  const previewMates =
    import.meta.env.DEV && devSamples && searchParams.get('mates') === 'demo' ? devSamples.PREVIEW_MATES : null
  const loading = status === 'loading' || (server.status === 'loading' && !server.data) || isReviewMyMatesLoading()

  // Every open mate, the closest first (2026-12-01: 친밀도 단계 높은 순 → 누적 함께한 시간 → 최근 연결 순; my-mates-source.ts).
  const mates = useMemo(
    () => mostCloseFirst(availableMates(home), (mate) => server.byMate.get(mate.id)),
    [home, server.byMate],
  )
  // A connection running now: the mate it is with is the one shown when `?mate=` is absent (the list itself keeps the
  // closeness order), so coming here from a call lands on that mate.
  // By id or server name (connected-mate.ts `runningMateOf`): either server entry of a persona listed twice is that mate.
  const runningMate = useMemo(
    () => runningMateOf({ session: state.activeSession, summary: activeSummary }, mates),
    [mates, state.activeSession, activeSummary],
  )

  const requestedMateId = searchParams.get('mate')
  const previewMate = import.meta.env.DEV ? previewMates?.find((mate) => mate.id === requestedMateId) : undefined
  const selectedMate = selectedCatalogMate(requestedMateId, mates) ?? runningMate ?? mates[0]
  const selectedId = previewMate?.id ?? selectedMate?.id
  const detail = selectedMate ? mateDetails[selectedMate.id] : undefined
  const mine = selectedMate ? server.byMate.get(selectedMate.id) : undefined
  // 「○○ 만나러 가기」 starts the connection right away, the same path as the home card's arrow (credits and an
  // ongoing connection are handled there); 「프로필 보기」 below it opens the mate's page.
  const meet = useConnectMate(selectedMate)
  // 세계관 examples (development with the local mock, and preview mates); production: none (mate-worlds.ts).
  const worldSamples = useMateWorldContent({
    enabled: features.world,
    mateId: previewMate ? 'chaerin' : selectedMate?.id,
    mateName: previewMate?.name ?? selectedMate?.name,
    mateImage: selectedMate?.image,
    samples: WORLD_SAMPLES_ON || Boolean(previewMate),
  })
  // 50 (2026-11-29): the server's episodes for the selected mate (none for preview mates).
  // The episodes of the server id the relation (`mine`) belongs to, so a persona listed twice never mixes one entry's
  // stage with the other's episodes; never connected: the /home card's id.
  const episodeMateId = mine?.serverIds[0] !== undefined ? String(mine.serverIds[0]) : selectedMate?.characterId
  const episodeChoice = useMateEpisodeChoice({ enabled: features.world && !previewMate, mateId: episodeMateId })
  const episodes = episodeChoice.content
  // 세계관 선택 (2026-12-03): the world the user chose for this mate (null: the server's next one, 50 `current`).
  const [worldChoice, setWorldChoice] = useState<{ mateId: string; episode: number } | null>(null)
  // The other mates' worlds (episodes and pictures) are read while this one shows, so switching never shows empty cards.
  usePrefetchOtherMateWorlds({ enabled: features.world && !previewMate, mates, selectedId: selectedMate?.id })

  // The big Live2D mate: the hero still shows first; the model is fetched only after the entry pour is over (the
  // scene reports it, so it is on screen too) and the browser is idle, then MatePreview crossfades to it.
  const [liveFor, setLiveFor] = useState<string | null>(null)
  const liveAllowed = Boolean(selectedId) && liveFor === selectedId
  const capsulePreview = Boolean(import.meta.env.DEV) && searchParams.get('capsules') === 'preview'
  const onSceneSettled = useCallback(() => {
    if (!selectedId) return
    const allow = () => setLiveFor(selectedId)
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(allow, { timeout: 1500 })
    else window.setTimeout(allow, 200)
  }, [selectedId])
  useEffect(() => {
    if (!selectedMate || !loadMateDetail || detail || !(liveAllowed || capsulePreview)) return
    void loadMateDetail(selectedMate.id, modelAttempt > 0).catch(() => {})
  }, [selectedMate, loadMateDetail, detail, modelAttempt, liveAllowed, capsulePreview])

  const selectMate = useCallback(
    (mateId: string) => {
      setPourKind('switch')
      const next = new URLSearchParams(searchParams)
      if (next.get('mate') !== mateId) {
        next.set('mate', mateId)
        setSearchParams(next)
      }
    },
    [searchParams, setSearchParams],
  )

  const capsules = useMemo(() => {
    if (import.meta.env.DEV && previewMate && devSamples) {
      return devSamples.generateDummyCapsules(previewMate.count, { seed: previewMate.seed, idPrefix: previewMate.id })
    }
    // 37 lists a mate's newest five connections: those are the jar's capsules (each opens its record card).
    return capsulesFromConnections(mine?.recent ?? [])
  }, [previewMate, devSamples, mine])
  const visit = useCapsuleVisit(capsuleVisitKey(state.profile.userId, selectedId ?? 'none'), capsules)

  // 「전체 보기」 (2026-12-01): every connection with the mate from 54, page by page, read only once the list opens.
  // The scene keeps 37's newest five. Keepsakes stay those of the scene's connections (CapsuleList): a keepsake is the
  // milestone of the time together from the very first connection, which is certain only for those five as the scene
  // counts them; an older row would need every page before it, so the list shows none rather than a wrong one.
  const listMate = !previewMate && mine && mine.connectionCount > 0 ? mine : null
  const fullList = useConnectionList(listView && listMate ? { serverIds: listMate.serverIds } : null)
  const listSource = useMemo<CapsuleListSource | undefined>(
    () =>
      listMate
        ? {
            rows: listCapsules(capsules, fullList.items),
            status: fullList.status,
            hasMore: fullList.hasMore,
            more: fullList.more,
            added: fullList.added,
            done: fullList.done,
            onMore: fullList.loadMore,
            onRetry: fullList.retry,
          }
        : undefined,
    [listMate, capsules, fullList.items, fullList.status, fullList.hasMore, fullList.more, fullList.added, fullList.done, fullList.loadMore, fullList.retry],
  )

  if (CapsuleJarPreview && searchParams.get('capsules') === 'preview') {
    return (
      <Suspense fallback={null}>
        <CapsuleJarPreview
          records={state.records}
          characterId={selectedMate?.characterId}
          mateId={selectedMate?.id ?? 'chaerin'}
          mateName={selectedMate?.name ?? '채린'}
          userId={state.profile.userId}
          model={detail?.model}
        />
      </Suspense>
    )
  }

  if (loading) {
    return (
      <MyMatesWindowFrame loadingScreen="my-mates">
        <div aria-busy="true">
          <span className="sr-only" role="status">
            내 메이트 정보를 불러오고 있어요.
          </span>
          <MyMatesSkeletonBody />
        </div>
      </MyMatesWindowFrame>
    )
  }

  if (server.status === 'error' && !server.data) {
    return (
      <MyMatesWindowFrame>
        <div className="my-mates-empty-box" role="alert">
          <p className="my-mates-empty-title">내 메이트 정보를 불러오지 못했어요.</p>
          <Button onClick={server.retry}>다시 시도</Button>
        </div>
      </MyMatesWindowFrame>
    )
  }

  if (!selectedMate || !selectedId) {
    return (
      <MyMatesWindowFrame>
        <CapsuleEmptyState
          className="my-mates-empty-box"
          message="아직 만날 수 있는 메이트가 없어요."
          action={<ButtonLink to="/">홈으로 가기</ButtonLink>}
        />
      </MyMatesWindowFrame>
    )
  }

  const mateName = previewMate?.name ?? selectedMate.name
  const totalSeconds = previewMate ? totalCapsuleSeconds(capsules) : mine?.totalConnectedSeconds ?? 0
  const firstMetAt = previewMate ? capsules[0]?.startedAt ?? null : mine?.firstMetAt ?? null

  // Affinity: the server's stage when it sends one, sample data in development (mate-features.ts decides). Production
  // without a server stage: a mate never met starts at 「1단계 · 처음 만남」 with every world locked; a mate met but
  // sent no stage shows no card (nothing is guessed).
  // The stage is put on the one stage table (affinity-stages.ts) by its name; a stage sent without names (37 `stageName:
  // null`) takes the table's names, its times and progress staying the server's.
  // Development only: `?affinity=1…5` puts the page at that stage with sample progress (the local mock tool sets it).
  const serverStage = normalizeAffinityStage(mine?.relation?.stage, mine?.relation?.stageName, mine?.relation?.nextStageName)
  const devStage = import.meta.env.DEV ? Number(searchParams.get('affinity')) : Number.NaN
  const neverMet = !previewMate && (mine?.connectionCount ?? 0) === 0
  const relation: (Partial<StudySettlement> & { stage: number; stageName: string }) | null = features.affinity
    ? import.meta.env.DEV && devSamples && Number.isInteger(devStage) && devStage >= 1 && devStage <= 5
      ? devSamples.sampleRelation(devSamples.sampleSecondsForStage(devStage))
      : serverStage && !previewMate
      ? { ...mine?.relation, ...serverStage, nextStageName: serverStage.nextStageName ?? undefined }
      : import.meta.env.DEV
        ? (devSamples?.sampleRelation(totalSeconds) ?? null)
        : neverMet
          ? notMetAffinity()
          : null
    : null
  // 세계관 (mate-worlds.ts): five places, opened by the stage above — a preview (the server picks a connection's
  // episode). What they are: 50's episodes, else the planning examples (development with the local mock, preview
  // mates), else 37's unlocks (「준비 중」 until the server names a type). Never met: all locked.
  const worlds = features.world && relation
    ? mateWorldsForStage(relation.stage, {
        met: previewMate ? capsules.length > 0 : (mine?.connectionCount ?? 0) > 0 || (import.meta.env.DEV && devStage >= 1),
        content: episodes ?? worldSamples ?? worldContentFromServer(mine?.unlocks),
      })
    : null
  // 세계관 선택 (2026-12-03): offered only when the server takes two or more worlds now (50 `selectable`, plus its own
  // `current`; world-select.ts). Today's server says `selectable` only once all five are open, so the choice stays
  // hidden until the backend changes that — then it opens with no front change. Offered, the connect button connects in
  // the chosen world (the user's choice while choosable, else the server's next one); 51 goes first only when it is not
  // already the server's (`needsEpisodePick`). Not offered (that, preview mates, no 50): the server's own pick as before.
  const serverMateId = episodeMateId && /^\d+$/.test(episodeMateId) ? Number(episodeMateId) : null
  const choosable = worlds && episodeChoice.loaded && !previewMate && serverMateId !== null ? choosableWorlds(worlds, episodeChoice.current) : []
  const pickable = Boolean(worlds) && choosable.length >= 2
  const chosenEpisode = pickable && worlds
    ? chosenWorldEpisode(worlds, episodeChoice.current, worldChoice?.mateId === selectedMate.id ? worldChoice.episode : null)
    : null
  const connectIn = (episode: number | null) => {
    if (episode === null || serverMateId === null || !needsEpisodePick(episode, episodeChoice.current)) {
      void meet.connect({ pickup: true })
      return
    }
    const mateId = selectedMate.id
    void meet.connect({
      pickup: true,
      episode: {
        mateServerId: serverMateId,
        code: episodeCode(episode),
        onPicked: episodeChoice.remember,
        // 409 EPISODE_LOCKED (an older server, or a world that closed): the choice goes back to the server's.
        onLocked: () => setWorldChoice(choice => (choice?.mateId === mateId ? null : choice)),
      },
    })
  }
  const connectWorld = pickable
    ? {
        busy: meet.busy,
        // Only the worlds the server takes now: an open world it does not is a preview only.
        canConnect: (world: MateWorld) => choosable.some(value => value.episode === world.episode),
        onConnect: (world: MateWorld) => {
          setWorldChoice({ mateId: selectedMate.id, episode: world.episode })
          connectIn(world.episode)
        },
      }
    : null
  // The one progress on the page: the affinity stage (the panel caption shows the stage, the column the rest).
  const affinity = relation ? affinityProgressView(relation, AFFINITY_STAGE_COUNT) : null
  // 친밀도 로드맵 (2026-11-29 team feedback): the five stages and the worlds they open in one card. The current and next
  // stage are the server's; the other names and hours the table's (affinity-roadmap.ts).
  const roadmap = relation
    ? {
        roadmap: affinityRoadmap(relation, worlds ?? []),
        mateId: selectedId,
        // Preview mates never remember a stage (nothing to play).
        userId: previewMate ? null : state.profile.userId,
        formatDuration: durationInMinutes,
        connectWorld,
      }
    : null

  const switcherMates: MateSwitcherItem[] = [
    ...mates.map((mate) => ({ id: mate.id, name: mate.name, image: cardArtFor(mate) })),
    ...(import.meta.env.DEV && previewMates ? previewMates : []).map((mate) => ({ id: mate.id, name: mate.name, image: chaerinArtwork.card, tint: mate.tint })),
  ]

  // The panel's mate: the big Live2D bust (gaze follows the pointer; the v2 hero still under reduced motion, while
  // loading and on failure).
  // Development preview mates reuse 채린's art in their own colours (a CSS filter on the whole layer).
  const mateLayer = (
    <div className="my-mates-live-tint" style={previewMate?.tint ? { filter: previewMate.tint } : undefined}>
    <MatePreview
      mode="detail"
      mateId={selectedMate.id}
      model={previewMate || !liveAllowed ? undefined : detail?.model}
      scope={`my-mates-panel:${state.profile.userId ?? 'guest'}:${selectedMate.id}:${modelAttempt}`}
      image={matePortrait(selectedMate.id, selectedMate.image)}
      name={mateName}
      paused={listView}
      suppressSpeech
      stageClassName="my-mates-live"
      framing={waistFraming}
      onRetry={() => setModelAttempt((value) => value + 1)}
    />
    </div>
  )
  const caption = (
    <>
      <p className="my-mates-caption-name">{mateName}</p>
      {firstMetAt && <p className="my-mates-caption-date">처음 만난 날 {formatFirstMetDate(firstMetAt)}</p>}
    </>
  )
  // The jar holds the newest five connections; the count covers all of them (37 totals, estimated past the five).
  const capsuleCount = previewMate || !mine
    ? capsules.reduce((sum, capsule) => sum + capsulesForConnection(capsule.durationSeconds), 0)
    : estimatedCapsuleCount(mine)
  // The list toggle sits in the recent block's title row; the main action takes the column's full width. The
  // column never scrolls, so the button always reads 「전체 보기」 however many rows it holds.
  const listToggle = () => (
    <button type="button" className="my-mates-list-toggle" aria-pressed={listView} onClick={() => setListView(!listView)}>
      {listView ? '장면으로 보기' : '전체 보기'}
    </button>
  )
  const actions = (
    <>
      {import.meta.env.DEV && previewMate ? (
        <span className="my-mates-meet my-mates-meet--disabled" aria-disabled="true">시안 메이트예요</span>
      ) : (
        // The tour's 「만나러 와」 step points at both actions together, so its line never covers 「프로필 보기」.
        <div className="my-mates-meet-group">
          {meet.error && <FeedbackMessage tone="error">{meet.error}</FeedbackMessage>}
          {/* 세계관 선택 (2026-12-03): the world it connects in, beside it; pressed, the five worlds to choose from. */}
          <div className={chosenEpisode !== null && worlds ? 'world-pick-row' : undefined}>
            <Button className="my-mates-meet" loading={meet.busy} onClick={() => connectIn(chosenEpisode)}>
              <Icon name="phone" size={16} />
              {`${mateName} 만나러 가기`}
            </Button>
            {chosenEpisode !== null && worlds && (
              <WorldSelectPicker
                worlds={worlds}
                choosable={choosable.map(world => world.episode)}
                chosen={chosenEpisode}
                disabled={meet.busy}
                onChoose={(episode) => setWorldChoice({ mateId: selectedMate.id, episode })}
              />
            )}
          </div>
          <div className="my-mates-profile-row">
            <Link to={`/mates/${selectedMate.id}`} className="my-mates-profile-link">프로필 보기</Link>
          </div>
        </div>
      )}
    </>
  )

  return (
    <MyMatesWindowFrame>
      {/* Pixel snow behind the page, richer with the affinity stage (stage 1 snow when affinity is off); it shows
          through the glass blocks as soft lights. */}
      <PixelSnow stage={relation?.stage ?? 1} glowBehind=".mate-game-block, .mate-switcher-chip" />
      <div className="my-mates-layout">
        <div className="my-mates-switcher-slot">
          <MateSwitcher mates={switcherMates} selectedId={selectedId} onSelect={selectMate} />
        </div>

        <div className="my-mates-scene">
          <Suspense fallback={<SkeletonLine className="my-mates-scene-loading" />}>
            <CapsuleJar
              // One scene per mate: nothing of the previous mate's opening or record card can linger.
              key={selectedId}
              ref={jarRef}
              pour={pourKind}
              mateId={selectedId}
              mateName={mateName}
              capsules={capsules}
              dropIds={visit.dropIds}
              mateLayer={mateLayer}
              caption={caption}
              onSettled={onSceneSettled}
              showHeader={false}
              listView={listView}
              onListViewChange={setListView}
              listSource={listSource}
              totals={{ connectionCount: previewMate ? undefined : mine?.connectionCount, capsuleCount, seconds: totalSeconds }}
            />
          </Suspense>
        </div>

        <MateTimeColumn
          totalSeconds={totalSeconds}
          connections={capsules}
          connectionCount={previewMate ? undefined : mine?.connectionCount ?? 0}
          capsuleCount={capsuleCount}
          newIds={visit.dropIds}
          affinity={affinity}
          roadmap={roadmap}
          mateName={mateName}
          theme={capsuleJarTheme(selectedId, mateName)}
          onOpen={(id) => jarRef.current?.openCapsule(id)}
          onPoint={(id) => jarRef.current?.highlight(id)}
          listToggle={capsules.length > 0 || listView ? listToggle : undefined}
          actions={actions}
        />
      </div>
    </MyMatesWindowFrame>
  )
}
