# 연결 결과 카드 떠다니는 그림

연결 결과 카드(오늘 함께한 통화의 기념 카드) 오른쪽 뒤에 떠다니는 유리 그림 세트. 모두 투명 배경 WebP이고, 내용(빛 번짐 포함)에 맞춰 잘라 긴 변을 512(또는 256)로 맞췄다. 어두운 화면(#0F0E17, 카드의 어두운 보라 유리) 위에 놓는 것을 기준으로 만들었다.

| 파일 | 크기(px) | 용량 | 내용 |
| --- | --- | --- | --- |
| `capsule-closed-a.webp` · `@256` | 453×512 · 226×256 | 21KB · 8KB | 닫힌 유리 캡슐, 오른쪽 위로 기운 대각선. frosted 흰 반쪽 + 보라 반쪽(1:1, 이음매 가운데), 안쪽 은은한 빛 |
| `capsule-closed-b.webp` · `@256` | 512×507 · 256×253 | 23KB · 8KB | 같은 캡슐을 보는 쪽으로 기울인 각도(이음매가 타원으로 보임). frosted 반쪽을 낮춰 A와 비슷한 밝기, 안쪽 빛 약하게 |
| `capsule-open.webp` · `@256` | 495×512 · 247×256 | 32KB · 11KB | 열린 캡슐: 보라 윗반쪽을 크게 들어 젖히고, 틈을 채운 빛과 새어 나오는 작은 빛 알갱이 |
| `heart.webp` · `@256` | 493×512 · 247×256 | 32KB · 11KB | 라벤더 유광 유리 하트, 가장자리 하이라이트 |
| `hearts.webp` · `@256` | 512×453 · 256×227 | 37KB · 13KB | 작은 유리 하트 3개 묶음(라벤더 3톤) — 단계 상승용 |
| `headset.webp` · `@256` | 512×444 · 256×222 | 32KB · 10KB | 오버이어 유리 헤드셋, 보라 유리 밴드·컵, frosted 귀 쿠션(통화) |
| `laptop.webp` · `@256` | 512×463 · 256×231 | 22KB · 8KB | 작은 유리 노트북, 옆에서 약간 위로 본 3/4 각도, 뚜껑 106°, 본체 두께·frosted 키보드·트랙패드·힌지, 베젤 안 은은한 보라 화면(노트북 앞에서 함께한 시간) |
| `hourglass.webp` · `@256` | 373×512 · 186×256 | 24KB · 8KB | 통통한 유리 모래시계, 보라 유리 뚜껑, 빛나는 라벤더 모래(함께한 시간) |
| `moon.webp` · `@256` | 483×512 · 241×256 | 37KB · 11KB | 도톰한 유리 초승달 + 작은 반짝이 별 하나(밤에 함께한 시간) |
| `sparkle.webp` · `@256` | 368×512 · 184×256 | 15KB · 5KB | 4각 반짝이 별(가운데 흰빛 → 끝 라벤더) |
| `sparkle-eight.webp` · `@256` | 512×512 · 256×256 | 19KB · 7KB | 8각 반짝이(긴 꼭짓점 4 + 짧은 꼭짓점 4) |
| `sparkle-six.webp` · `@256` | 473×512 · 236×256 | 27KB · 9KB | 6각 작은 반짝이(고른 짧은 꼭짓점, 라벤더가 더 많음) |
| `orb.webp` | 256×256 | 7KB | 흐린 작은 유리 구슬(배경 깊이용, 256만) |

- 색은 새로 만들지 않았다: `src/shared/three/capsule-shape.ts`의 `BRAND_CAPSULE_COLORS`(#EEE9FF · #C4B0FF · #B9A3FB)와 `docs/DESIGN_TOKENS.json`의 violet(#C4B9F3 · #AC95F8 · #241C3E). 금색 없음.
- 캡슐 비율은 `CAPSULE_ASPECT`(159.9/364.04). 로고와 달리 두 반쪽을 1:1로, 이음매를 가운데에 둔다(2026-11-29 결정).
- 밝은 배경에서는 frosted 반쪽·반짝이가 묻히므로 어두운 화면 전용이다.

## 다시 렌더링하기

Blender 5.x(Cycles)가 필요하다. 외부 이미지·생성 서비스는 쓰지 않는다. 전체 세트가 Apple GPU(Metal)에서 약 4분.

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
| `RECORD_FLOATERS_ONLY` | 전부 | 쉼표로 이름 지정(`capsule-open,heart`, 새 그림은 `headset,laptop,hourglass,moon,hearts,sparkle-eight,sparkle-six`) |
| `RECORD_FLOATERS_QUALITY` | 86 | WebP 품질 |
| `RECORD_FLOATERS_RAW` | 시스템 임시 폴더/record-floaters-raw | 16비트 원본 PNG(저장소에 넣지 않음) |

스크립트는 각 그림을 1200² 장면에서 렌더한 뒤, 밝은 부분에 빛 번짐을 더하고(구슬은 전체를 흐리게) 내용에 맞춰 잘라 면적 평균으로 줄여 저장한다.
