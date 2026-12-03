import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { cssViewport, toCss } from '@/shared/lib/app-zoom'
import { useReducedMotion } from '@/shared/lib/use-reduced-motion'
import { Icon } from '@/shared/ui/Icon'
import { StageDialogueBox } from '@/features/mates/components/StageDialogueBox'
import { HandText } from '@/features/mates/components/HandText'
import { useHandwriting } from '@/features/mates/use-handwriting'
import { AiBadge, ConceptAuthCard, ConceptEmailLinks, ConceptKakaoButton, ConceptLogo, TypedLine } from './ConceptAuth'
import { CONCEPT_MATES, type ConceptMate } from './concept-mates'

/**
 * Concept a 「캡슐을 고르는 문」 (a-2: character cards). Two mates float in a dark room; hovering one brings it closer and
 * shows who it is; choosing one dives the camera into it (DIVE_MS) and lands on today's split login (the mate's scene on
 * the left, the login card on the right). Picking a mate is never required: 「바로 로그인」 is under the doors.
 */
type Variant = 'capsule' | 'card'
type Phase = 'choose' | 'diving' | 'inside'

/** The camera's rush into the door (0.8–1.2 s asked); the inside then settles for SETTLE_MS (CSS). */
const DIVE_MS = 1000
/** Reduced motion: a plain fade out and in. */
const FADE_MS = 260

export function ConceptCapsuleDoor({ variant }: { variant: Variant }) {
  const reduced = useReducedMotion()
  const [phase, setPhase] = useState<Phase>('choose')
  const [chosen, setChosen] = useState<ConceptMate | null>(null)
  const [dive, setDive] = useState<CSSProperties>({})
  /** a-2: where the chosen card starts growing from (CSS px). */
  const [expandFrom, setExpandFrom] = useState<Rect | null>(null)
  /** Bumps when coming back from the inside, to replay the room's return. */
  const [returned, setReturned] = useState(0)
  const spaceRef = useRef<HTMLDivElement>(null)
  const doorRefs = useRef(new Map<string, HTMLButtonElement>())
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  function enter(mate: ConceptMate) {
    const space = spaceRef.current?.getBoundingClientRect()
    const door = doorRefs.current.get(mate.id)?.querySelector('.lc-door-body')?.getBoundingClientRect()
    if (space && door) {
      // Ratios only (zoom-safe, DESIGN_SYSTEM 넓은 화면 확대): aim at the face in a capsule, at the card's middle.
      const aimY = variant === 'capsule' ? 0.3 : 0.5
      const x = ((door.left + door.width / 2 - space.left) / space.width) * 100
      const y = ((door.top + door.height * aimY - space.top) / space.height) * 100
      // The capsule is flown into (deep, then the glow takes over). The card is not zoomed: it grows (CardExpand).
      const scale = 9
      setDive({ '--dive-x': `${x}%`, '--dive-y': `${y}%`, '--dive-scale': scale } as CSSProperties)
      setExpandFrom(variant === 'card' && !reduced
        ? { top: toCss(door.top - space.top), left: toCss(door.left - space.left), width: toCss(door.width), height: toCss(door.height) }
        : null)
    }
    setChosen(mate)
    setPhase('diving')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setPhase('inside'), reduced ? FADE_MS : DIVE_MS)
  }

  function leave() {
    const from = chosen
    setPhase('choose')
    setReturned((n) => n + 1)
    // Focus goes back to the door that was chosen.
    requestAnimationFrame(() => { if (from) doorRefs.current.get(from.id)?.focus({ preventScroll: true }) })
  }

  return (
    <div className="lc-a" data-variant={variant} data-phase={phase} data-reduced={reduced || undefined}>
      <div
        ref={spaceRef}
        key={returned}
        className="lc-a-space"
        data-returning={returned > 0 || undefined}
        style={{ ...dive, ...(chosen?.colorStyle ?? {}) }}
        inert={phase !== 'choose'}
        aria-hidden={phase === 'inside' || undefined}
      >
        <span className="lc-a-dust" aria-hidden="true" />
        <span className="lc-a-dust lc-a-dust--far" aria-hidden="true" />
        <header className="lc-a-head">
          <ConceptLogo white className="lc-a-logo" />
        </header>
        <div className="lc-a-intro">
          <h1 className="lc-a-title">오늘은 누구랑 공부할까요?</h1>
          <p className="lc-a-lead">{variant === 'capsule' ? '캡슐' : '카드'}을 누르면 그 메이트에게 들어가요.</p>
        </div>
        <ul className="lc-a-doors" aria-label="메이트 고르기">
          {CONCEPT_MATES.map((mate, index) => (
            <li key={mate.id} className="lc-a-door-item" style={mate.colorStyle}>
              <button
                ref={(node) => { if (node) doorRefs.current.set(mate.id, node); else doorRefs.current.delete(mate.id) }}
                type="button"
                className="lc-door"
                data-chosen={chosen?.id === mate.id && phase !== 'choose' ? 'true' : undefined}
                aria-label={`${mate.name}, AI 캐릭터, ${mate.relation}. 들어가기`}
                onClick={() => enter(mate)}
              >
                <span className="lc-door-bob" style={{ '--bob-delay': `${index * -2.7}s` } as CSSProperties}>
                  {variant === 'capsule' ? <CapsuleBody mate={mate} /> : <CardBody mate={mate} />}
                </span>
                <span className="lc-door-plate" aria-hidden="true">
                  <span className="lc-door-plate-row">
                    <strong className="lc-door-name">{mate.name}</strong>
                    <AiBadge />
                  </span>
                  <span className="lc-door-relation">{mate.relation}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <footer className="lc-a-quick" aria-label="바로 로그인">
          <span className="lc-a-quick-label">메이트는 나중에 골라도 돼요</span>
          <ConceptKakaoButton size="md" className="lc-a-quick-kakao" />
          <ConceptEmailLinks loginLabel="이메일 로그인" className="lc-a-quick-email" />
        </footer>
      </div>

      <span className="lc-a-flash" aria-hidden="true" style={chosen?.colorStyle} />
      {expandFrom && chosen && phase !== 'choose' && <CardExpand mate={chosen} from={expandFrom} />}

      {phase === 'inside' && chosen && <InsideView mate={chosen} variant={variant} reduced={reduced} onBack={leave} />}
    </div>
  )
}

type Rect = { top: number; left: number; width: number; height: number }

/**
 * a-2's move: a copy of the chosen card grows from its place to the whole screen while the room fades, and the mate
 * slides to where the split login draws them; the inside then fades in over it.
 */
function CardExpand({ mate, from }: { mate: ConceptMate; from: Rect }) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const card = ref.current
    if (!card) return
    const { width, height } = cssViewport()
    // The inside's left column centre (login-concepts.css `.lc-inside` --panel-w: clamp(440px, 38vw, 580px)).
    const panel = Math.min(580, Math.max(440, width * 0.38))
    const timing = { duration: DIVE_MS, easing: 'cubic-bezier(0.5, 0, 0.2, 1)', fill: 'forwards' } as const
    const grow = card.animate([
      { top: `${from.top}px`, left: `${from.left}px`, width: `${from.width}px`, height: `${from.height}px`, borderRadius: '20px' },
      { top: '0px', left: '0px', width: `${width}px`, height: `${height}px`, borderRadius: '0px' },
    ], timing)
    const slide = card.querySelector('.lc-card-mate')?.animate([{ left: '50%' }, { left: `${width > 760 ? (width - panel) / 2 : width / 2}px` }], timing)
    return () => { grow.cancel(); slide?.cancel() }
  }, [from])
  return (
    <span ref={ref} className="lc-card lc-card-expand" style={{ ...mate.colorStyle, top: from.top, left: from.left, width: from.width, height: from.height }} aria-hidden="true">
      <img className="lc-card-bg" src={mate.world.landscape} alt="" draggable={false} />
      <img className="lc-card-mate" src={mate.hero} alt="" draggable={false} />
      <span className="lc-card-shade" />
    </span>
  )
}

/** The capsule: a tall pill of the mate's glass (clear top, tinted bottom) with the mate standing inside. */
function CapsuleBody({ mate }: { mate: ConceptMate }) {
  const { hand, pending } = useHandwriting(mate.hand, mate.greeting)
  return (
    <span className="lc-door-body lc-capsule">
      <span className="lc-capsule-halo" aria-hidden="true" />
      <span className="lc-capsule-shell">
        <span className="lc-capsule-back" />
        <img className="lc-capsule-mate" src={mate.hero} alt="" draggable={false} />
        <span className="lc-capsule-tint" />
        <span className="lc-capsule-seam" />
        <span className="lc-capsule-shine" />
      </span>
      <span className="lc-capsule-core" aria-hidden="true" />
      <span className="lc-capsule-floor" aria-hidden="true" />
      {/* A tag on the glass in the mate's own hand (their greeting): shown with the name on hover. */}
      <span className="lc-capsule-tag" data-hand={hand} data-hand-pending={pending || undefined} aria-hidden="true">
        <HandText text={mate.greeting} hand={hand} />
      </span>
    </span>
  )
}

/** The character card: the mate in front of their EP.01 world. */
function CardBody({ mate }: { mate: ConceptMate }) {
  return (
    <span className="lc-door-body lc-card">
      <img className="lc-card-bg" src={mate.world.landscape} alt="" draggable={false} />
      <img className="lc-card-mate" src={mate.hero} alt="" draggable={false} />
      <span className="lc-card-shade" />
      <span className="lc-card-shine" />
      <span className="lc-card-ep">EP.01 · {mate.world.place}</span>
    </span>
  )
}

/** After the dive: today's split login with the chosen mate's scene. */
function InsideView({ mate, variant, reduced, onBack }: { mate: ConceptMate; variant: Variant; reduced: boolean; onBack: () => void }) {
  const titleRef = useRef<HTMLDivElement>(null)
  useEffect(() => { titleRef.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true }) }, [])
  return (
    <div className="lc-inside" data-from={variant} style={mate.colorStyle}>
      <div className="lc-inside-stage">
        <img className="lc-inside-bg" src={mate.world.landscape} alt="" draggable={false} />
        <img className="lc-inside-mate" src={mate.hero} alt="" draggable={false} />
        <span className="lc-inside-scrim" aria-hidden="true" />
        <div className="lc-inside-caption">
          <button type="button" className="lc-inside-back" onClick={onBack}>
            <Icon name="arrow" size={15} className="rotate-180" />
            다른 메이트 보기
          </button>
          <span className="lc-name-chip">{mate.name}</span>
          <AiBadge />
        </div>
        <div className="lc-inside-dialogue">
          <StageDialogueBox name={mate.name} passive className="lc-stage-box">
            <TypedLine key={mate.id} text={mate.greeting} reducedMotion={reduced} />
          </StageDialogueBox>
        </div>
      </div>
      <main className="lc-inside-panel" ref={titleRef}>
        <ConceptAuthCard title={<>{mate.name}이<br />기다리고 있어요</>} lead="노트북 앞의 시간을 함께 보내요." />
      </main>
    </div>
  )
}
