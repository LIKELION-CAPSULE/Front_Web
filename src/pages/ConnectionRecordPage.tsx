import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router'
import { useBackend } from '@/features/backend/backend-context'
import { useServerReport } from '@/features/backend/use-server-report'
import { creditsExhausted, useServerCredits } from '@/features/backend/server-credits'
import { useDemo } from '@/features/demo/demo-context'
import { availableMates, launchMateId, mateHandwriting, mateProfile } from '@/features/mates/catalog'
import { ConnectMateButton } from '@/features/mates/components/ConnectMateButton'
import { MateWorldDialog } from '@/features/mates/components/MateWorldTile'
import { MatePreview } from '@/features/mates/components/MatePreview'
import { recordStillImage } from '@/features/mates/record-stills'
import { recallCallBackground } from '@/features/mates/call-scene-background'
import { recordOutfitCode } from '@/features/mates/call-outfit'
import { resolveCallTapCount } from '@/features/mates/call-tap-count'
import { matePortrait } from '@/features/mates/artwork'
import { recordCameraSeconds } from '@/features/session/focus'
import { AppNavigation } from '@/app/components/AppNavigation'
import { HeaderAccount } from '@/app/components/HeaderAccount'
import { SiteHeader } from '@/app/components/SiteHeader'
import { CapsuleRecordCard, CapsuleRecordLayout } from '@/features/reports/components/CapsuleRecordCard'
import { ConnectionRecordCardSkeleton, ConnectionRecordLoadingActions, ConnectionRecordMateSkeleton } from '@/features/reports/components/ConnectionRecordSkeleton'
import { connectionOutfitCode, reportClosingLineAudioUrl, reportFirstMeet, reportSettlement, reportTapCount } from '@/features/backend/adapters'
import { engineAllowlist } from '@/features/mate-render/engine-allowlist'
import { useClosingLineAudio } from '@/features/mates/use-closing-line-audio'
import { formatNextStageCaption, resolveStageProgress } from '@/features/mates/affinity-progress'
import { AFFINITY_STAGES, normalizeAffinityStage } from '@/features/mates/affinity-stages'
import { previewStagePair, recordAffinity, recordAffinityMotion, recordOpensStage } from '@/features/reports/record-affinity'
import { resolveMateFeatures } from '@/features/mates/mate-features'
import { episodeLabel, openedWorldFrom, WORLD_COPY, worldHue, worldName } from '@/features/mates/mate-worlds'
import { useMateWorldContent } from '@/features/mates/use-mate-worlds'
import { useMateEpisodes } from '@/features/mates/use-mate-episodes'
import { Button, ButtonLink } from '@/shared/ui/Button'
import NotFoundPage from '@/pages/NotFoundPage'
import '@/features/auth/login-backgrounds/desktop/desktop.css'
import '@/features/mates/mates.css'
import '@/features/mates/connections.css'


export default function ConnectionRecordPage() {
  const { connectionId } = useParams()
  // Arriving from the call's hang-up motion: the card plays its entrance (connections.css).
  const location = useLocation()
  const entrance = (location.state as { hangup?: boolean } | null)?.hangup ? 'hangup' : undefined
  // Right after hanging up the screen has no site header (user decision 2026-11-28): the card's 「홈으로」 is the way out.
  // A record opened from 내 기록 · 캡슐 keeps it. (A reload has no state, so the header comes back: harmless.)
  const bare = entrance === 'hangup'
  const backend = useBackend()
  const { state } = useDemo()
  const { record, error, retry, redirectTo, missing } = useServerReport(connectionId)
  // The server's balance (8 · 16 · 20 · 28 · 33, as the call screen): `backend.wallet` is a local preview's, null in production.
  const serverCredits = useServerCredits(backend.me?.userId)
  const [modelAttempt, setModelAttempt] = useState(0)
  // Dev server only: force the level-up card (true) or the regular card (false) instead of what the record says.
  const [devLevelUp, setDevLevelUp] = useState<boolean | null>(null)
  // The world a stage-up opened, in its window (the card's 「새 세계관이 열렸어요」 row).
  const [worldOpen, setWorldOpen] = useState(false)

  const mates = availableMates(backend.home)
  // A non-launch server mate (「말포이」) maps to none: the page shows no mate rather than 채린 (catalog.ts `launchMateId`).
  const recordMateId = record
    ? launchMateId({ id: record.characterIds[0], name: record.characterName ?? record.serverReport?.mate?.name }, mates)
    : undefined
  const matchedMate = record
    ? mates.find((value) => value.id === recordMateId)
    : mates.length === 1
      ? mates[0]
      : undefined
  const profile = record ? matchedMate ?? mateProfile(recordMateId) : matchedMate

  const mateId = matchedMate?.id
  const detail = mateId ? backend.mateDetails[mateId] : undefined
  // The stage-up's world: 50's episodes (as 내 메이트 · 메이트 상세); the examples only in development with the local
  // mock (production: none).
  const worldsOn = resolveMateFeatures(import.meta.env.DEV, null).world
  // The episodes of the server mate this record (and its relation) belongs to, not the /home card's id of the persona.
  const worldEpisodes = useMateEpisodes({ enabled: worldsOn, mateId: matchedMate ? record?.characterIds[0] ?? matchedMate.characterId : undefined })
  const worldSamples = useMateWorldContent({ enabled: worldsOn, mateId, mateName: profile?.name, mateImage: matchedMate?.image })
  const loadMateDetail = backend.loadMateDetail

  // The closing line's pre-made voice (22 · 23 `closingLineAudioUrl`): once, straight after the hang-up, with 메이트 음성 on.
  // A record opened from 내 기록 · 캡슐 or after a reload is silent (use-closing-line-audio.ts).
  const closingVoice = useClosingLineAudio({
    connectionId: record ? String(record.id) : undefined,
    url: reportClosingLineAudioUrl(record?.serverReport, engineAllowlist()),
    fresh: entrance === 'hangup',
  })

  useEffect(() => {
    if (!mateId || !loadMateDetail || detail) return
    void loadMateDetail(mateId, modelAttempt > 0).catch(() => {})
  }, [mateId, loadMateDetail, detail, modelAttempt])

  if (redirectTo) {
    return (
      <Navigate
        to={state.activeSession?.mateId ? `/connect/${state.activeSession.mateId}` : redirectTo}
        replace
      />
    )
  }
  // No such record for this account (the server's 404): the same 404 screen as an unknown address.
  if (missing) return <NotFoundPage />

  const header = bare ? null : (
    <SiteHeader
      sticky
      navigation={<AppNavigation />}
      account={
        state.profile.loggedIn ? (
          <HeaderAccount />
        ) : (
          <ButtonLink to="/login" size="sm" variant="secondary">
            로그인
          </ButtonLink>
        )
      }
    />
  )

  // Loading and error states share the two-column frame, so the card's entrance plays once and the content swaps in.
  if (!record) {
    return (
      <>
        {header}
        <main id="main-content" tabIndex={-1} className="connection-record-page focus:outline-none" data-entrance={entrance} data-bare={bare || undefined}>
          <CapsuleRecordLayout mate={<ConnectionRecordMateSkeleton />}>
            <div className="capsule-record-stack">
              <section
                className="capsule-record-card connection-record-window"
                aria-labelledby="connection-record-title"
                data-loading-screen={!error ? 'connection-record' : undefined}
              >
                {error ? (
                  <div role="alert">
                    <h1 id="connection-record-title" className="capsule-record-title">연결 기록을 불러오지 못했어요.</h1>
                    <p className="capsule-record-summary">잠시 뒤 다시 시도해 주세요.</p>
                    <div className="capsule-record-error-actions">
                      <Button onClick={retry}>다시 시도</Button>
                      <ButtonLink to="/" variant="secondary">홈으로</ButtonLink>
                    </div>
                  </div>
                ) : (
                  <div aria-busy="true">
                    <h1 id="connection-record-title" className="sr-only">연결 기록</h1>
                    <span className="sr-only" role="status">연결 기록을 불러오고 있어요.</span>
                    <ConnectionRecordCardSkeleton actions={bare ? <ConnectionRecordLoadingActions /> : undefined} />
                  </div>
                )}
              </section>
            </div>
          </CapsuleRecordLayout>
        </main>
      </>
    )
  }

  if (!profile) return <Navigate to="/records" replace />

  const name = profile.name
  const mate = matchedMate
  const report = record.serverReport
  const relation = reportSettlement(report)
  // The affinity of the record (record-affinity.ts): the stage's name is the server's, else the stage table's (서도현's
  // 22 came without one: the line had no stage and its bar collapsed); the previous stage's name is the table's for
  // `stageBefore`; where the connection's own part of the bar started follows from `creditedSeconds`.
  const affinity = recordAffinity(report?.relation)
  const recordLevelUp = Boolean(affinity?.levelUp)
  const levelUp = devLevelUp ?? recordLevelUp
  // A forced stage-up (dev only) on a record that did not rise shows a consistent pair (previewStagePair), never the record's
  // first stage after a borrowed later one (「아는 사이 → 처음 만남」).
  const devPreview = devLevelUp === true && !recordLevelUp
  const preview = devPreview ? previewStagePair(affinity) : null
  const stage = preview
    ? { previous: preview.previous, current: preview.current }
    : {
        previous: affinity?.previousStageName || relation?.previousStageName?.trim() || undefined,
        current: affinity?.stageName || relation?.stageName?.trim() || undefined,
      }
  const creditExhausted = creditsExhausted(serverCredits)
  // A stage-up opens that stage's world (mate-worlds.ts `openedWorldFrom`): the new stage from the record, put on the stage
  // table by its name; its content from 50's episodes, else 22 · 23 `relation.unlocked[]` (the type is not fixed yet) or
  // the examples. The
  // first meeting (22 · 23 `firstMeet`, or the first stage reached) opens EP.01 without a stage-up: the regular card carries the
  // same line (`recordOpensStage`).
  const newStage = preview
    ? preview.stage
    : levelUp
      ? normalizeAffinityStage(affinity?.stage ?? relation?.stage, stage.current)?.stage
      : recordOpensStage(affinity, reportFirstMeet(report)) ?? undefined
  const openedWorld = worldsOn && newStage
    ? openedWorldFrom(newStage, { episodes: worldEpisodes, unlocked: devPreview ? undefined : report?.relation?.unlocked, samples: worldSamples })
    : null
  // The bar: the server's progress, else the one the seconds left give; with a stage and nothing else it still shows, empty.
  const stageProgress = resolveStageProgress(relation) ?? affinity?.progress ?? (stage.current ? 0 : undefined)
  // Straight after the hang-up the bar plays from where this connection started; a record opened later (내 기록, 내 메이트)
  // shows the final value. (Reduced motion: the card shows the final value too.)
  const progressMotion = entrance === 'hangup' && !devPreview ? recordAffinityMotion(affinity) : null
  // The next stage's name: the server's when it sends one (37), else the stage table's (22 · 23 send none); none at the last.
  const nextStageNumber = affinity?.stage ? affinity.stage + 1 : null
  const nextStageName = relation?.nextStageName?.trim()
    || (nextStageNumber ? AFFINITY_STAGES.find((item) => item.stage === nextStageNumber)?.name : undefined)

  // The model's record face; the still before it wears the same one (record-stills.ts).
  const recordFace = levelUp ? 'celebrate' : 'smile'
  // The room the call was in (kept per connection when it started; a stage-up's new world is not it), else the usual room.
  const sceneBackground = recallCallBackground(String(record.id))
  // What she wore in the call: 22 · 23 `outfit` once sent, else this tab's memory of the call, else the default.
  const outfit = recordOutfitCode(connectionOutfitCode(report), String(record.id))
  const tapCount = resolveCallTapCount(String(record.id), reportTapCount(report))
  const previewScope = `record:${state.profile.userId ?? 'guest'}:${profile.id}:${record.id}:${modelAttempt}`

  return (
    <>
      {header}
      <main id="main-content" tabIndex={-1} className="connection-record-page focus:outline-none" data-entrance={entrance} data-bare={bare || undefined}>
        <CapsuleRecordCard
          // Switching states (dev) remounts it, so the content plays its opening again.
          key={levelUp ? 'levelup' : 'record'}
          titleId="connection-record-title"
          mateName={name}
          portrait={
            <MatePreview
              mode="record"
              mateId={profile.id}
              model={detail?.model}
              scope={previewScope}
              image={matePortrait(profile.id, mate?.image)}
              name={name}
              paused={false}
              stageClassName="connection-record-stage"
              initialExpression={recordFace}
              stillImage={recordStillImage(profile.id, recordFace, outfit)}
              sceneBackground={sceneBackground}
              outfit={outfit}
              onRetry={() => setModelAttempt((value) => value + 1)}
              talking={closingVoice.speaking}
              onSettled={closingVoice.onStageSettled}
            />
          }
          quote={report?.closingLine?.trim() || undefined}
          quoteHandwriting={mateHandwriting(profile.id)}
          quoteVoice={{
            speaking: closingVoice.speaking,
            button: closingVoice.offer ? { playing: closingVoice.playing, onToggle: closingVoice.toggle } : undefined,
          }}
          startedAt={record.startedAt}
          endedAt={record.endedAt}
          // 「N번째 캡슐」 and the timeline: 22 · 23 have no count or stretches yet (backend request); the card leaves them out.
          capsuleNumber={undefined}
          timeline={undefined}
          floaterSeed={String(record.id)}
          stage={stage}
          levelUp={levelUp}
          stats={{
            togetherSeconds: recordCameraSeconds(record),
            connectionSeconds: record.studySeconds,
            dialogueCount: typeof report?.messageCount === 'number' ? report.messageCount : undefined,
            // The server's total of strokes (22 · 23), else this tab's own count; nothing when there is none.
            tapCount: tapCount || undefined,
          }}
          nextStageCaption={formatNextStageCaption(relation) ?? undefined}
          nextStageName={nextStageName}
          nextStageSeconds={relation?.nextLevelSeconds}
          stageProgress={stageProgress ?? undefined}
          gainSeconds={devPreview ? undefined : affinity?.creditedSeconds || undefined}
          progressMotion={progressMotion}
          revealBaseMs={entrance === 'hangup' ? 900 : 120}
          unlock={
            openedWorld
              ? {
                  caption: WORLD_COPY.stageUp,
                  episode: episodeLabel(openedWorld.episode),
                  place: openedWorld.placeholder ? undefined : worldName(openedWorld),
                  imageUrl: openedWorld.backgroundUrl,
                  hue: worldHue(openedWorld.episode),
                  onOpen: () => setWorldOpen(true),
                }
              : undefined
          }
          // TODO(카드 이미지 저장): pass `onSaveImage` once the card can be saved as an image; until then no button.
          homeTo="/"
          reconnect={mate ? <ConnectMateButton mate={mate} label="다시 연결하기" errorPlacement="above" /> : undefined}
          notice={
            creditExhausted ? (
              <>
                친구를 초대하면 둘 다 크레딧 1,000을 받아요
                <Link to="/credits/invite" className="connection-record-invite-link">친구 초대</Link>
              </>
            ) : undefined
          }
        />
        {worldOpen && openedWorld && (
          <MateWorldDialog world={openedWorld} mateName={name} mateId={profile.id} onClose={() => setWorldOpen(false)} />
        )}
        {import.meta.env.DEV && (
          <button
            type="button"
            className="capsule-record-dev-toggle"
            aria-pressed={levelUp}
            onClick={() => setDevLevelUp(!levelUp)}
          >
            <span>DEV</span>
            {levelUp ? '일반 기록 보기' : '친밀도 상승 카드 보기'}
          </button>
        )}
      </main>
    </>
  )
}
