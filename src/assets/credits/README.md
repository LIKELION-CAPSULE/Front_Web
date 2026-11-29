# 내 크레딧 일러스트

내 크레딧 화면(`/credits`, `src/pages/CreditsPage.tsx`, `features/credits/components/CreditArt.tsx`)의 잔액 카드 옆 그림. 화면 시안(2026-11-29)의 「지갑에 든 캡슐」을 따르되, 사용자 요청으로 지갑을 둘러싼 코인과 반짝이는 별빛은 넣지 않았다. 캡슐은 서비스의 3D 캡슐을 그대로 쓰고, 지갑은 같은 3D 느낌으로 새로 만들었다.

| 파일 | 크기 | 쓰는 곳 |
|---|---|---|
| `credit-wallet.webp` | 682×773 | 위가 열린 보라 지갑(앞판의 캡슐 배지, 오른쪽 끈과 단추) |
| `credit-capsule.webp` | 440×560 | 지갑 주머니에 선 열린 캡슐(정본 3D 캡슐, 메이트 상세 캡슐과 같은 열림 상태) |

캡슐이 주머니 안에 들어가 보이도록, 지갑 그림을 캡슐 아래와 위에 두 번 그린다. 위쪽 그림은 주머니 앞쪽 입구선 아래(앞판)만 남기도록 잘라 낸다. 잘라 내는 선은 `CreditArt.tsx`의 `WALLET_FRONT`(지갑 그림 기준 %)이며, 그림을 바꾸면 이 값도 같이 바꾼다. 궤도 링 두 개는 그림이 아니라 SVG로 그린다.

## 만든 방법
- **지갑**:
  1. Figma AI 이미지 생성(`gpt-image-2.5-flare`)으로 단색 어두운 배경(#141022) 위에 만들었다. 작업 파일은 Figma 드래프트 "CAPSULE credits illustrations"다.
  2. 밝은 몸통을 마스크로 잡고, 몸통에 둘러싸인 어두운 주머니 안쪽을 채워 불투명하게 남겼다.
  3. 몸통 바깥의 바닥 빛만 배경색을 알파로 바꿨다(color-to-alpha, 배경보다 밝은 픽셀만, 노이즈 임계값 0.1). 내용 영역만 잘라 투명 WebP(품질 90)로 저장했다.
- **캡슐**: `src/assets/capsule/capsule-render.html`의 정본 캡슐(`state=open`)이다. `scripts/render-capsule-stills.mjs`의 `CAPSULE_STILLS` 항목으로 다시 그린다(`src/assets/capsule/README.md`).

## 생성 프롬프트
- **지갑**: Cute glossy 3D render for a game-style app UI, centered, slight front three-quarter view from a little above: one chubby rounded soft-cornered wallet pouch made of glossy violet purple material, standing upright. The wallet is OPEN AT THE TOP like a pocket: its top edge is open and you can see a dark deep-purple empty inner pocket behind the front panel, completely empty inside. The front panel's top edge is a clean gentle curve. A rounded lavender strap wraps around the right side with one round glossy lavender button clasp. On the front center a small rounded-square inset badge with a simple embossed white capsule pill icon. Soft pastel 3D style like a premium mobile game icon, violet and lavender palette, soft rim light, soft violet glow under it. Plain solid very dark navy purple background (#141022). No coins, no stars, no sparkles, no particles, no text, no other objects, nothing inside the wallet.
