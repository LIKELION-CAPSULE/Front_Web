import { mateColorStyle } from '@/features/mates/capsule-jar/capsule-jar-theme'
import { useParams, useSearchParams } from 'react-router'
import { useEffect, useState, type CSSProperties } from 'react'
import { useBackend } from '@/features/backend/backend-context'
import { useDemo } from '@/features/demo/demo-context'
import { availableMates, withComingSoon } from '@/features/mates/catalog'
import { ConnectMateButton } from '@/features/mates/components/ConnectMateButton'
import { MateAlertButton } from '@/features/mates/components/MateAlertButton'
import { matePortrait } from '@/features/mates/artwork'
import { AppNavigation } from '@/app/components/AppNavigation'
import { HeaderAccount } from '@/app/components/HeaderAccount'
import { SiteHeader } from '@/app/components/SiteHeader'
import { Button, ButtonLink } from '@/shared/ui/Button'
import { FeedbackMessage } from '@/shared/ui/FeedbackMessage'
import { MatePreview } from '@/features/mates/components/MatePreview'
import { VoiceSampleButton } from '@/features/mates/components/VoiceSampleButton'
import { MateWorldStrip } from '@/features/mates/components/MateWorldStrip'
import { resolveMateFeatures } from '@/features/mates/mate-features'
import { normalizeAffinityStage } from '@/features/mates/affinity-stages'
import { mateWorldsForStage, worldContentFromServer } from '@/features/mates/mate-worlds'
import { useMateWorldContent } from '@/features/mates/use-mate-worlds'
import { useMyMates } from '@/features/mates/use-my-mates'
import { useMateEpisodeChoice } from '@/features/mates/use-mate-episodes'
import { worldConnectOption, worldSelection } from '@/features/mates/world-select'
import { WorldSelectPicker } from '@/features/mates/components/WorldSelectPicker'
import NotFoundPage from './NotFoundPage'
import capsuleOpen from '@/assets/capsule/capsule-open.webp'
import '@/features/auth/login-backgrounds/desktop/desktop.css'
import '@/features/mates/mates.css'
import '@/features/mates/mate-detail.css'

export default function MateDetailPage() {
  const { mateId } = useParams()
  const { home, mateDetails, loadMateDetail, mateContentVersion } = useBackend()
  const { state } = useDemo()
  const [searchParams] = useSearchParams()
  const myMates = useMyMates()
  const [attempt, setAttempt] = useState(0)
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null)

  const mates = availableMates(home)
  const mate = mates.find((value) => value.id === mateId)
  const id = mate?.id
  const key = `${state.profile.userId}:${id}:${mateContentVersion}`
  const detail = id ? mateDetails[id] : undefined
  const error = failure?.key === key ? failure.message : ''
  const features = resolveMateFeatures(import.meta.env.DEV, searchParams.get('features'))
  // 세계관 examples (development with the local mock); production: the server's content or 「준비 중」 (mate-worlds.ts).
  const worldSamples = useMateWorldContent({ enabled: features.world, mateId: id, mateName: mate?.name, mateImage: mate?.image })
  // 50 (2026-11-29): the server's episodes — place, sample line, background, outfit and when each opened.
  // With its `current` (the episode the next connection uses), for the world picker beside the connect button (2026-12-03).
  const episodeChoice = useMateEpisodeChoice({ enabled: features.world, mateId: mate?.characterId })
  const episodes = episodeChoice.content
  /** 세계관 선택 (2026-12-03): the world the user chose for this mate (null: the server's next one). */
  const [worldChoice, setWorldChoice] = useState<{ mateId: string; episode: number } | null>(null)

  useEffect(() => {
    if (!id || !loadMateDetail) return
    let alive = true
    void loadMateDetail(id, attempt > 0).catch((reason) => {
      if (alive) {
        setFailure({
          key,
          message: reason instanceof Error ? reason.message : '요청을 처리하지 못했어요.',
        })
      }
    })
    return () => {
      alive = false
    }
  }, [id, key, attempt, loadMateDetail])

  if (!mate) return <NotFoundPage />

  const introduction = detail?.introduction ?? mate.introduction
  const description = detail?.description ?? mate.description
  const intro = detail?.intro ?? mate.intro
  // 31 wins over the /home card (it is read for this page): coming soon closes the connection.
  // The connect button gets the same value (a card still marked coming soon must not stop a mate 31 says is open).
  const comingSoon = detail?.comingSoon ?? Boolean(mate.comingSoon)
  // The outline name behind the hero: one letter per step down a diagonal (채 / 린, 서 / 도 / 현), so letters never
  // sit on top of each other however long the name is. Longer names get smaller letters (mate-detail.css).
  const nameLetters = Array.from(mate.name)

  // 세계관, as on 내 메이트: five places opened by the affinity stage (37 내 메이트), a preview only (the world a
  // connection opens in is the server's, or the one chosen with the picker beside the connect button). Content: 50's episodes, else the local examples, else 37's unlocks. Signed out
  // or never met: all five locked (「첫 연결 후 열려요」). Left out while 37 is still loading, for a mate met but sent no stage (nothing is
  // guessed) and for a mate not open yet.
  const mine = myMates.byMate.get(mate.id)
  const signedIn = state.profile.loggedIn
  const met = (mine?.connectionCount ?? 0) > 0
  const stage = normalizeAffinityStage(mine?.relation?.stage, mine?.relation?.stageName)?.stage ?? (met ? null : 1)
  // 37 still loading (signed in, no earlier answer): the strip is on its way, so its place is held with same-size
  // placeholders (MateWorldStrip `worlds` null) — it is the one thing in this column that arrives late, and the
  // connect button under it would otherwise be pushed down when it does. 50 only changes the cards' words, not their size.
  const worldsWanted = features.world && !comingSoon
  const worldsLoading = worldsWanted && signedIn && myMates.status === 'loading' && !myMates.data
  const worlds =
    worldsWanted && !worldsLoading && stage !== null
      ? mateWorldsForStage(stage, { met, content: episodes ?? worldSamples ?? worldContentFromServer(mine?.unlocks) })
      : null
  // 세계관 선택 (2026-12-03, as on 내 메이트): one picker beside the connect button, the only way to choose (the strip's
  // cards and their windows only preview). Offered only for a mate met, with 50 read and two or more worlds the server
  // takes now (world-select.ts); hidden while anything is loading. Connecting in a world that is not the server's next
  // one sends 51 first, then 16 (use-connect-mate.ts), and a 409 puts the choice back.
  const serverMateId = /^\d+$/.test(mate.characterId) ? Number(mate.characterId) : null
  const selection = worldSelection({
    worlds,
    current: episodeChoice.current,
    ready: episodeChoice.loaded && signedIn && met && !worldsLoading && serverMateId !== null,
    choice: worldChoice?.mateId === mate.id ? worldChoice.episode : null,
  })
  const mateKey = mate.id
  const episodeOption = worldConnectOption({
    chosen: selection?.chosen,
    current: episodeChoice.current,
    serverMateId,
    onPicked: episodeChoice.remember,
    onLocked: () => setWorldChoice(choice => (choice?.mateId === mateKey ? null : choice)),
  })

  return (
    <>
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
      <main id="main-content" tabIndex={-1} className="mate-hero focus:outline-none" style={mateColorStyle(mate.id, mate.name) as CSSProperties}>
        {/* Space backdrop: soft nebulae, faint stars, and the mate's name set huge in outline behind everything. */}
        <div className="mate-hero-backdrop" aria-hidden="true" style={{ '--outline-count': nameLetters.length } as CSSProperties}>
          {nameLetters.map((letter, index) => (
            <span
              key={index}
              className="mate-hero-outline"
              data-tone={index % 2 ? 'deep' : 'light'}
              style={{ '--outline-index': index } as CSSProperties}
            >
              {letter}
            </span>
          ))}
        </div>

        {/* The mate, large and floating: Live2D that only follows the cursor (still portrait until it loads). */}
        <div className="mate-hero-figure">
          <div className="mate-hero-glow" aria-hidden="true" />
          {/* Luminous capsule orbits surround the canonical capsule render. */}
          <div className="mate-hero-capsules" aria-hidden="true">
            <svg className="mate-hero-orbits" viewBox="0 0 220 220">
              <rect className="mate-hero-orbit mate-hero-orbit--a" x="62" y="20" width="96" height="180" rx="48" />
              <rect className="mate-hero-orbit mate-hero-orbit--b" x="62" y="20" width="96" height="180" rx="48" />
            </svg>
            <img src={capsuleOpen} width={500} height={500} alt="" draggable={false} />
          </div>
          <div className="mate-hero-stage">
            <MatePreview
              mateId={mate.id}
              model={detail?.model}
              scope={key}
              image={matePortrait(mate.id, mate.image)}
              name={mate.name}
              paused={false}
              suppressSpeech
              onRetry={() => setAttempt((value) => value + 1)}
            />
          </div>
        </div>

        <section className="mate-hero-info page-container" aria-labelledby="mate-name">
          <div className="mate-hero-copy">
            {/* Her name with a small chip beside it (her voice); a long name or a narrow window puts
                it on the line under it. */}
            <div className="mate-hero-title">
              <h1 id="mate-name" className="mate-hero-name">
                {mate.name}
              </h1>
              <div className="mate-hero-chips">
                <div className="mate-hero-chip-slot">
                  <VoiceSampleButton
                    className="mate-hero-voice"
                    url={detail?.voiceSampleUrl}
                    disabled={false}
                    iconSize={16}
                  />
                </div>
              </div>
            </div>
            {introduction && <p className="mate-hero-tagline">{introduction}</p>}
            {intro && <p className="mate-hero-situation">{intro}</p>}
            {mate.firstLine && <p className="mate-hero-description mate-hero-first-line">“{mate.firstLine}”</p>}
            {description && <p className="mate-hero-description">{description}</p>}

            {/* 세계관 in the place the info tiles had (2026-11-29 user request): EP.01–05 in one sideways row, each card the
                place's picture, its name and a line of hers. While 37 loads: placeholder cards of the same size (2026-12-01,
                nothing shifts when it arrives); nothing (no gap) while the feature is off or for a mate met with no stage. */}
            {(worlds || worldsLoading) && <MateWorldStrip worlds={worlds} mateName={mate.name} mateId={mate.id} className="mate-hero-world" />}

            <div className="mate-hero-actions">
              {comingSoon ? <MateAlertButton mate={mate} /> : (
                <ConnectMateButton
                  mate={withComingSoon(mate, comingSoon)}
                  pickup
                  episode={episodeOption}
                  picker={selection && worlds ? (busy) => (
                    <WorldSelectPicker
                      worlds={worlds}
                      choosable={selection.choosable}
                      chosen={selection.chosen}
                      disabled={busy}
                      mateId={mate.id}
                      mateName={mate.name}
                      onChoose={(episode) => setWorldChoice({ mateId: mateKey, episode })}
                    />
                  ) : undefined}
                />
              )}
              {/* Under the button but out of the flow (mate-detail.css): it goes when 31 arrives and must not pull the page up. */}
              {loadMateDetail && !detail && !error && (
                <p role="status" className="mate-hero-status mate-hero-status--loading">
                  메이트를 불러오고 있어요.
                </p>
              )}
            </div>
            {error && (
              <div className="mate-hero-status">
                <FeedbackMessage tone="error">{error}</FeedbackMessage>
                <Button
                  size="sm"
                  variant="secondary"
                  className="mt-3"
                  onClick={() => {
                    setFailure(null)
                    setAttempt((value) => value + 1)
                  }}
                >
                  다시 시도
                </Button>
              </div>
            )}
          </div>
        </section>
      </main>
    </>
  )
}
