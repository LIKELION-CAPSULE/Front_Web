import { mateColorStyle } from '@/features/mates/capsule-jar/capsule-jar-theme'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { useEffect, useState, type CSSProperties, type MouseEvent } from 'react'
import { useBackend } from '@/features/backend/backend-context'
import { useDemo } from '@/features/demo/demo-context'
import { ageRatingLabel, availableMates, withComingSoon } from '@/features/mates/catalog'
import { ConnectMateButton } from '@/features/mates/components/ConnectMateButton'
import { AgeRatingMark, VoiceWaveIcon } from '@/features/mates/components/MateDetailMarks'
import { MateAlertButton } from '@/features/mates/components/MateAlertButton'
import { matePortrait } from '@/features/mates/artwork'
import { HeaderAccount } from '@/app/components/HeaderAccount'
import { SiteHeader } from '@/app/components/SiteHeader'
import { Icon } from '@/shared/ui/Icon'
import { Button, ButtonLink } from '@/shared/ui/Button'
import { FeedbackMessage } from '@/shared/ui/FeedbackMessage'
import { MatePreview } from '@/features/mates/components/MatePreview'
import { VoiceSampleButton } from '@/features/mates/components/VoiceSampleButton'
import { WorldCard } from '@/features/mates/components/AffinityWorldCard'
import { resolveMateFeatures } from '@/features/mates/mate-features'
import { normalizeAffinityStage } from '@/features/mates/affinity-stages'
import { mateWorldsForStage, worldContentFromServer } from '@/features/mates/mate-worlds'
import { useMateWorldContent } from '@/features/mates/use-mate-worlds'
import { useMyMates } from '@/features/mates/use-my-mates'
import { useMateEpisodes } from '@/features/mates/use-mate-episodes'
import NotFoundPage from './NotFoundPage'
import capsuleOpen from '@/assets/capsule/capsule-open.webp'
import '@/features/auth/login-backgrounds/desktop/desktop.css'
import '@/features/mates/mates.css'
import '@/features/mates/mate-detail.css'

type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void) => { finished: Promise<void> }
}

export default function MateDetailPage() {
  const { mateId } = useParams()
  const navigate = useNavigate()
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
  const episodes = useMateEpisodes({ enabled: features.world, mateId: mate?.characterId })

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
  // 31 wins over the /home card (it is read for this page): coming soon closes the connection, the rating is the server's.
  // The connect button gets the same value (a card still marked coming soon must not stop a mate 31 says is open).
  const comingSoon = detail?.comingSoon ?? Boolean(mate.comingSoon)
  const ageRating = detail?.ageRating ?? mate.ageRating
  // The outline name behind the hero: one letter per step down a diagonal (채 / 린, 서 / 도 / 현), so letters never
  // sit on top of each other however long the name is. Longer names get smaller letters (mate-detail.css).
  const nameLetters = Array.from(mate.name)

  // 세계관, as on 내 메이트: five places opened by the affinity stage (37 내 메이트), a preview only (the server picks
  // the episode a connection opens in). Content: 50's episodes, else the local examples, else 37's unlocks. Signed out
  // or never met: all five locked (「첫 연결 후 열려요」). Left out while 37 is still loading, for a mate met but sent no stage (nothing is
  // guessed) and for a mate not open yet.
  const mine = myMates.byMate.get(mate.id)
  const signedIn = state.profile.loggedIn
  const met = (mine?.connectionCount ?? 0) > 0
  const stage = normalizeAffinityStage(mine?.relation?.stage, mine?.relation?.stageName)?.stage ?? (met ? null : 1)
  const worlds =
    features.world && !comingSoon && stage !== null && (!signedIn || myMates.status !== 'loading' || myMates.data)
      ? mateWorldsForStage(stage, { met, content: episodes ?? worldSamples ?? worldContentFromServer(mine?.unlocks) })
      : null

  function handleBackToHome(event: MouseEvent<HTMLAnchorElement>) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return
    }
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const doc = document as ViewTransitionDocument
    if (reduced || typeof doc.startViewTransition !== 'function') return
    event.preventDefault()
    doc.startViewTransition(() => {
      navigate('/')
    })
  }

  return (
    <>
      <SiteHeader
        sticky
        navigation={
          <nav aria-label="현재 위치" className="detail-breadcrumb">
            <Link to="/" onClick={handleBackToHome}>
              홈
            </Link>
            <Icon name="chevron" size={14} />
            <span aria-current="page">{mate.name}</span>
          </nav>
        }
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
              showAgeBadge={false}
              onRetry={() => setAttempt((value) => value + 1)}
            />
          </div>
        </div>

        <section className="mate-hero-info page-container" aria-labelledby="mate-name">
          <div className="mate-hero-copy">
            {/* Her name with two small chips beside it (the age rating, her voice); a long name or a narrow window puts
                them on the line under it. */}
            <div className="mate-hero-title">
              <h1 id="mate-name" className="mate-hero-name" data-tour="mate-detail-name">
                {mate.name}
              </h1>
              <div className="mate-hero-chips">
                <span className="mate-hero-chip" data-tour="mate-detail-age" title="연령 등급">
                  <AgeRatingMark rating={ageRating} />
                  <span className="sr-only">연령 등급 </span>
                  {ageRatingLabel(ageRating)}
                </span>
                <div className="mate-hero-chip-slot" data-tour="mate-detail-voice">
                  <VoiceSampleButton
                    className="mate-hero-voice"
                    url={detail?.voiceSampleUrl}
                    disabled={false}
                    idleLabel="목소리 듣기"
                    idleArt={<VoiceWaveIcon size={18} />}
                    iconSize={16}
                  />
                </div>
              </div>
            </div>
            {introduction && <p className="mate-hero-tagline" data-tour="mate-detail-tagline">{introduction}</p>}
            {intro && <p className="mate-hero-situation" data-tour="mate-detail-intro">{intro}</p>}
            {mate.firstLine && <p className="mate-hero-description mate-hero-first-line">“{mate.firstLine}”</p>}
            {description && <p className="mate-hero-description">{description}</p>}

            {/* 세계관 in the place the info tiles had (2026-11-29 user request): the picture large, the world's name and a
                line of hers; nothing (no gap) while the feature is off, 37 is loading or there is none. */}
            {worlds && (
              <WorldCard worlds={worlds} mateName={mate.name} resetKey={`${mate.id}:${stage}`} className="mate-hero-world" layout="card" tour="mate-detail-world" />
            )}

            <div className="mate-hero-actions" data-tour="mate-detail-connect">
              {comingSoon ? <MateAlertButton mate={mate} /> : <ConnectMateButton mate={withComingSoon(mate, comingSoon)} pickup />}
            </div>

            {loadMateDetail && !detail && !error && (
              <p role="status" className="mate-hero-status">
                메이트를 불러오고 있어요.
              </p>
            )}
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
