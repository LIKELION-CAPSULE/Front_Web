import { useState } from 'react'
import { useReducedMotion } from '@/shared/lib/use-reduced-motion'
import { StageDialogueBox } from '@/features/mates/components/StageDialogueBox'
import { AiBadge, ConceptEmailLinks, ConceptKakaoButton, ConceptLogo, MateSwitch, TypedLine } from './ConceptAuth'
import { CONCEPT_MATES, conceptMate } from './concept-mates'

/**
 * Concept b 「세계관 장면 + 대사창」: the whole screen is the mate's EP.01 world, the mate looks at you, and the call
 * screen's dialogue box (StageDialogueBox) greets you; the sign-in sits in the box like a reply. No new motion is given
 * to the mate (the model has no wave): the still only breathes in and the line types out.
 */
export function ConceptWorldDialogue() {
  const reduced = useReducedMotion()
  const [mateId, setMateId] = useState<string>(CONCEPT_MATES[0]!.id)
  const mate = conceptMate(mateId)
  return (
    <div className="lc-b" style={mate.colorStyle}>
      <div key={mate.id} className="lc-b-scene" aria-hidden="true">
        <picture>
          <source media="(max-aspect-ratio: 4/5)" srcSet={mate.world.portrait} />
          <img className="lc-b-bg" src={mate.world.landscape} alt="" draggable={false} />
        </picture>
        <img className="lc-b-mate" src={mate.hero} alt="" draggable={false} />
      </div>
      <span className="lc-b-shade" aria-hidden="true" />

      <header className="lc-b-top">
        <div className="lc-b-brand">
          <ConceptLogo white className="lc-b-logo" />
          <p className="lc-b-tagline">AI 메이트가 화면 너머에서 같이 공부해 줘요</p>
        </div>
        <div className="lc-b-meta">
          <span className="lc-b-ep"><span className="lc-b-ep-no">EP.01</span> {mate.world.place}</span>
          <AiBadge />
          <MateSwitch mates={CONCEPT_MATES} current={mate.id} onChange={setMateId} />
        </div>
      </header>

      <main className="lc-b-dialogue">
        <h1 className="sr-only">CAPSULE 로그인</h1>
        <StageDialogueBox
          name={mate.name}
          passive
          className="lc-stage-box lc-b-box"
          footer={
            <div className="lc-b-actions">
              <span className="kakao-signup-note">5초 만에 빠른 회원가입</span>
              <ConceptKakaoButton className="lc-b-kakao" />
              <ConceptEmailLinks />
            </div>
          }
        >
          <TypedLine key={mate.id} text={mate.greeting} reducedMotion={reduced} />
        </StageDialogueBox>
      </main>
    </div>
  )
}
