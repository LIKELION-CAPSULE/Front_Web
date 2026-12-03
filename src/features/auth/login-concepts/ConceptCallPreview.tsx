import { useState } from 'react'
import { useReducedMotion } from '@/shared/lib/use-reduced-motion'
import { Icon } from '@/shared/ui/Icon'
import { StageDialogueBox } from '@/features/mates/components/StageDialogueBox'
import defaultAvatar from '@/assets/avatars/posters/haru.webp'
import { AiBadge, ConceptEmailLinks, ConceptKakaoButton, ConceptLogo, MateSwitch, TypedLine } from './ConceptAuth'
import { CONCEPT_MATES, conceptMate } from './concept-mates'

/**
 * Concept c 「통화·미니 모드 미리보기」: the call window with the mate, the corner tile where you will be (the default
 * avatar: no camera is asked for), and the sign-in under it. 「작게 보기」 shrinks the window to the mini mode's size
 * and docks it in the corner over a stand-in for the user's other work. Labelled 「미리보기」: no fake connecting state
 * or call time.
 */
export function ConceptCallPreview() {
  const reduced = useReducedMotion()
  const [mateId, setMateId] = useState<string>(CONCEPT_MATES[0]!.id)
  const [mini, setMini] = useState(false)
  const mate = conceptMate(mateId)
  return (
    <div className="lc-c" data-mini={mini || undefined} style={mate.colorStyle}>
      <header className="lc-c-head">
        <ConceptLogo white className="lc-c-logo" />
        <MateSwitch mates={CONCEPT_MATES} current={mate.id} onChange={setMateId} />
      </header>

      {/* What the user was working on: the mini window floats over it. */}
      <div className="lc-c-desk" aria-hidden="true">
        <div className="lc-c-desk-bar"><span /><span /><span /></div>
        <div className="lc-c-desk-body">
          <span className="lc-c-desk-title" />
          {Array.from({ length: 7 }, (_, index) => <span key={index} className="lc-c-desk-line" style={{ width: `${92 - ((index * 17) % 38)}%` }} />)}
        </div>
        <p className="lc-c-desk-note">공부하던 창 위에 작게 떠 있어요</p>
      </div>

      <section className="lc-c-call" aria-label={`${mate.name}과의 통화 화면 미리보기`}>
        <img key={`bg-${mate.id}`} className="lc-c-call-bg" src={mate.world.landscape} alt="" draggable={false} />
        <img key={`m-${mate.id}`} className="lc-c-call-mate" src={mate.hero} alt="" draggable={false} />
        <div className="lc-c-call-top">
          <span className="lc-c-preview-tag">미리보기</span>
          <span className="lc-name-chip">{mate.name}</span>
          <AiBadge />
          <span className="lc-c-relation">{mate.relation}</span>
        </div>
        <figure className="lc-c-self">
          <img src={defaultAvatar} alt="" draggable={false} />
          <figcaption><span className="lc-c-self-name">나</span> 기본 아바타</figcaption>
        </figure>
        <div className="lc-c-line">
          <StageDialogueBox name={mate.name} passive className="lc-stage-box lc-c-box">
            <TypedLine key={mate.id} text={mate.greeting} reducedMotion={reduced} />
          </StageDialogueBox>
        </div>
        <button type="button" className="lc-c-size" aria-pressed={mini} onClick={() => setMini((value) => !value)}>
          <Icon name={mini ? 'pipExit' : 'pip'} size={16} />
          {mini ? '크게 보기' : '작게 보기'}
        </button>
      </section>

      <main className="lc-c-auth">
        <h1 className="lc-c-title">화면 너머에서 메이트가 같이 공부해요</h1>
        <p className="lc-c-lead">카메라는 통화를 시작할 때 허락을 받고 켜요. 지금은 아무것도 켜지 않았어요.</p>
        <div className="lc-c-auth-row">
          <ConceptKakaoButton className="lc-c-kakao" />
          <ConceptEmailLinks />
        </div>
      </main>
    </div>
  )
}
