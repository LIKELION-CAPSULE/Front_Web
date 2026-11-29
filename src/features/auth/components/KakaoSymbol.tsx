import kakaoSymbol from '@/assets/brand/kakao/kakao-symbol.svg'

/**
 * Kakao's official speech-bubble symbol for the Kakao login button (Kakao Developers › 리소스 다운로드 › 카카오 로그인).
 * Brand resource, not a product icon: the AnimateIcons set does not apply. Never recolour or reshape it; the button
 * sets only its size (`.kakao-button-symbol`). Decorative: the button label names the action.
 */
export function KakaoSymbol() {
  return <img src={kakaoSymbol} alt="" aria-hidden="true" draggable={false} className="kakao-button-symbol" />
}
