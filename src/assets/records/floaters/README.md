# 연결 결과 카드 떠다니는 그림

연결 결과 카드(오늘 함께한 통화의 기념 카드) 오른쪽 뒤에 떠다니는 유리 그림 세트. 모두 투명 배경 WebP이고, 내용(빛 번짐 포함)에 맞춰 잘라 긴 변을 512(또는 256)로 맞췄다. 어두운 화면(#0F0E17, 카드의 어두운 보라 유리) 위에 놓는 것을 기준으로 만들었다.

| 파일 | 크기(px) | 용량 | 내용 |
| --- | --- | --- | --- |
| `capsule-closed-a.webp` · `@256` | 453×512 · 226×256 | 21KB · 8KB | 닫힌 유리 캡슐, 오른쪽 위로 기운 대각선. frosted 흰 반쪽 + 보라 반쪽(1:1, 이음매 가운데), 안쪽 은은한 빛 |
| `capsule-closed-b.webp` · `@256` | 512×500 · 256×250 | 25KB · 8KB | 같은 캡슐을 보는 쪽으로 기울인 각도(이음매가 타원으로 보임), 안쪽 빛 약하게 |
| `capsule-open.webp` · `@256` | 398×512 · 199×256 | 25KB · 9KB | 열린 캡슐: 보라 윗반쪽이 들려 기울고 틈새로 빛이 새어 나옴 |
| `heart.webp` · `@256` | 493×512 · 247×256 | 32KB · 11KB | 라벤더 유광 유리 하트, 가장자리 하이라이트 |
| `sparkle.webp` · `@256` | 368×512 · 184×256 | 15KB · 5KB | 4각 반짝이 별(가운데 흰빛 → 끝 라벤더) |
| `orb.webp` | 256×256 | 7KB | 흐린 작은 유리 구슬(배경 깊이용, 256만) |

- 색은 새로 만들지 않았다: `src/shared/three/capsule-shape.ts`의 `BRAND_CAPSULE_COLORS`(#EEE9FF · #C4B0FF · #B9A3FB)와 `docs/DESIGN_TOKENS.json`의 violet(#C4B9F3 · #AC95F8 · #241C3E). 금색 없음.
- 캡슐 비율은 `CAPSULE_ASPECT`(159.9/364.04). 로고와 달리 두 반쪽을 1:1로, 이음매를 가운데에 둔다(2026-11-29 결정).
- 밝은 배경에서는 frosted 반쪽·반짝이가 묻히므로 어두운 화면 전용이다.

## 다시 렌더링하기

Blender 5.x(Cycles)가 필요하다. 외부 이미지·생성 서비스는 쓰지 않는다. 전체 세트가 Apple GPU(Metal)에서 약 2분.

```bash
/Applications/Blender.app/Contents/MacOS/Blender -b -P scripts/render-record-floaters.py
# 일부만, 빠른 미리보기:
RECORD_FLOATERS_ONLY=heart,orb RECORD_FLOATERS_SAMPLES=32 RECORD_FLOATERS_OUT=/tmp/rf \
  /Applications/Blender.app/Contents/MacOS/Blender -b -P scripts/render-record-floaters.py
```

| 환경 변수 | 기본값 | 뜻 |
| --- | --- | --- |
| `RECORD_FLOATERS_OUT` (또는 `-- <폴더>`) | 이 폴더 | 출력 위치 |
| `RECORD_FLOATERS_SAMPLES` | 384 | Cycles 샘플 수 |
| `RECORD_FLOATERS_ONLY` | 전부 | 쉼표로 이름 지정(`capsule-open,heart`) |
| `RECORD_FLOATERS_QUALITY` | 86 | WebP 품질 |
| `RECORD_FLOATERS_RAW` | 시스템 임시 폴더/record-floaters-raw | 16비트 원본 PNG(저장소에 넣지 않음) |

스크립트는 각 그림을 1200² 장면에서 렌더한 뒤, 밝은 부분에 빛 번짐을 더하고(구슬은 전체를 흐리게) 내용에 맞춰 잘라 면적 평균으로 줄여 저장한다.
