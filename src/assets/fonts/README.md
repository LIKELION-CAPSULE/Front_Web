# 게임 UI·손글씨 서체 배포 기록 (2026-12-01)

앱 본문·UI는 Pretendard, 대표 문장은 Hahmlet이다([brand/README.md](../brand/README.md)). 아래 세 서체는 예외로만 쓴다: 규칙은 [docs/DESIGN_SYSTEM.md §6.5](../../../docs/DESIGN_SYSTEM.md). 모두 **자체 호스팅**한다(외부 CDN 요청 없음). 파일·CSS는 `scripts/build-font-slices.py`로 다시 만들 수 있다. 슬라이스별 바이트·SHA-256은 각 폴더의 `slices.json`.

## 갈무리11 Bold (`galmuri/`) — 작은 게임 UI 라벨

- 용도: 통화·기록 대사창 이름표(「채린 | 말하는 중」), 친밀도 상승 라벨과 단계 칩, 출석 길 「N일차」, 세계관 「EP.0N」. 본문에는 쓰지 않는다.
- 원본: npm `galmuri@2.40.3`의 `dist/Galmuri11-Bold.ttf`(SHA-256 `5265b2f437fe81f0c8095b44c0173dd9a276b58a42552bf983f21c0e69e6e8af`). Copyright (c) 2019–2025 Lee Minseo. SIL OFL 1.1, **Reserved Font Name 없음**이라 글자 범위를 잘라도(서브셋) 이름을 바꿀 필요가 없다. [OFL 원문](../../../public/licenses/Galmuri-OFL.txt).
- 가공: fontTools 4.55.3 `fontTools.subset`(`--flavor=woff2`, 글리프 윤곽·힌팅 그대로)으로 글자 범위만 세 조각으로 나눴다. 브라우저는 화면의 글자가 속한 조각만 받는다(`unicode-range`).

  | 조각 | 글자 | woff2 |
  | --- | --- | --- |
  | `Galmuri11-Bold-core` | ASCII, 고정 라벨의 한글(`scripts/build-font-slices.py`의 `CORE_TEXT`: 메이트 이름·단계 이름·말하는 중·친밀도 상승·일차) | 3.4 KB |
  | `Galmuri11-Bold-ksx1001` | KS X 1001 한글 2,350자 중 나머지(서버가 보내는 메이트·단계 이름 등) | 38 KB |
  | `Galmuri11-Bold-rest` | 그 밖의 모든 글리프(희귀 음절·기호) | 134 KB |

- 로딩: `font-display: swap`. 받지 못하면 Pretendard 굵게. 14px(이름표)·11–12px(라벨)에서만 쓴다.

## 나눔손글씨 펜 = Nanum Pen Script (`nanum-pen/`) · 나눔손글씨 붓 = Nanum Brush Script (`nanum-brush/`) — 채린·서도현의 손글씨

- 용도: 메이트가 남기는 말(연결 기록의 마무리 한마디, 내 기록 상단 한마디, 기록 카드의 한마디). 채린 = 펜, 서도현 = 붓(사용자 결정 2026-12-01, 후보 비교 후. 처음에 고른 Poor Story는 Pretendard와 비슷해 손글씨 느낌이 약하다는 의견으로 붓으로 교체했다).
- 원본: Google Fonts [`ofl/nanumpenscript`](https://github.com/google/fonts/tree/main/ofl/nanumpenscript)(원본 TTF SHA-256 `6f0d1ab29c7894010dc88831fb7a0a51edb79136e450344183de5b1a8b52bd43`), [`ofl/nanumbrushscript`](https://github.com/google/fonts/tree/main/ofl/nanumbrushscript)(원본 TTF SHA-256 `27ceaf578c96f594cdf07fe0181b251790acbb746a164e45c1f6473f89911a31`). Copyright (c) 2010 NHN Corporation; Sandoll Communications 디자인. SIL OFL 1.1, **Reserved Font Name(Nanum, NanumPen, NanumBrush 등)이 있어** 수정본에는 그 이름을 쓸 수 없다. 그래서 직접 서브셋·재인코딩하지 않고 **Google Fonts가 배포하는 woff2 조각을 그대로(바이트 변경 없이) 받아** 자체 호스팅한다(각 93조각, 합계 펜 1.28 MB / 붓 1.50 MB; 각 조각의 출처 URL·SHA-256은 `slices.json`). CSS의 `unicode-range`는 Google이 선언한 값 그대로이고, 파일은 바꾸지 않은 채 CSS 디스크립터(`size-adjust` 등, 아래)만 더한다. `@font-face`의 이름 `Capsule Hand Nanum Pen/Brush`는 CSS 안 별칭일 뿐이다. OFL 원문: [펜](../../../public/licenses/NanumPenScript-OFL.txt) · [붓](../../../public/licenses/NanumBrushScript-OFL.txt).
- 글리프: 둘 다 한글 11,172자 전부. **없는 글자: 「」 … · — ♥** (→ HandText가 화면에서만 `...` `“ ”` `-` `ㆍ`(가운뎃점 `·` 대신, U+318D)로 대신 그림, 원문은 그대로. 두 서체 모든 조각의 cmap을 fontTools로 확인. ♥는 대체 없이 보통 글꼴로 둔다. 대체 기호의 조각도 줄과 함께 받는다: `handwritingShownText`).
- **크기 보정 (`size-adjust`)**: 손글씨는 같은 font-size에서 글자가 작게 그려져(같은 18px에서 잉크 높이가 Pretendard의 펜 75%·붓 81%), 처음 후보 시트에서 붓을 28px로 키웠더니 오히려 125%로 커 보였다. 화면마다 font-size를 정하지 않고 **서체 단위로 @font-face에서 보정**한다: 한글 일상 음절 96자의 잉크 높이 중앙값이 Pretendard 500과 같아지게 `size-adjust`(펜 132.3% · 붓 125%), 잉크 세로 중심이 같은 줄 상자 안에서 Pretendard와 같은 높이에 오도록 `ascent-override`/`descent-override`(펜 84/16% · 붓 67/33%), `line-gap-override: 0%`. 줄 높이는 각 화면의 고정값 그대로라 상자 높이가 변하지 않는다. 시작값은 `python3 scripts/build-font-slices.py ink …`(fontTools 글리프 경계)로, 최종값은 브라우저 렌더 잉크 실측으로 정했다.

  | 18px / 줄 30px, 96음절 중앙값 | 잉크 높이 | 폭 | 중심(대 Pretendard) |
  | --- | --- | --- | --- |
  | Pretendard 500 | 15.50px (100%) | 14.50px | 기준 |
  | 나눔펜 보정 전 → 후 | 11.62px (75.0%) → 15.50px (**100.0%**) | 10.38 → 13.75px (94.8%) | −0.88 → +0.12px |
  | 붓 보정 전 → 후 | 12.50px (80.6%) → 15.62px (**100.8%**) | 10.62 → 13.50px (93.1%) | −1.00 → +0.06px |
  | 붓 28px(후보 시트, 보정 없음) | 19.38px (125.0%) | 16.75px | −0.94px |

  17px·16px·14px 줄에서도 잉크 높이는 Pretendard의 98–101%다. 캡슐 기록 카드의 한마디는 본문이 Hahmlet(Pretendard보다 3–4% 큼)이라 그 줄에서는 96–97% 정도로 읽힌다.

## 로딩 구조

- 갈무리: `src/styles/pixel-font.css`(+ `fonts/pixel-font-faces.css`)를 그 라벨을 그리는 컴포넌트(StageDialogueBox, AttendancePath, MateWorldTile, CapsuleRecordCard)가 가져온다. 라벨이 없는 화면에는 CSS도 폰트도 없다.
- 손글씨: 서체마다 CSS(`src/styles/fonts/hand-*.css`, 약 90개 @font-face)를 **그 서체가 필요한 순간에만 동적 import**(`handwriting-fonts.ts`)하고, 그 줄의 글자가 속한 조각만 받는다(한 줄 약 40–110 KB). 폰트가 준비되기 전에는 그 줄을 투명하게 두고(`data-hand-pending`, `color: transparent` — `visibility:hidden`은 스크린리더에서도 한마디를 숨긴다), 1.5초 안에 못 받으면 보통 글꼴로 둔다. 레이아웃이 튀지 않도록 `font-display: swap`에 더해 준비 전에 글자를 보이지 않게 하는 방식을 택했다.
- 파일은 `/assets/…`로 해시되어 나가므로 `vercel.json`의 `immutable` 캐시를 그대로 받고, `vite.config.ts`의 `assetsInlineLimit`로 woff2는 CSS에 인라인되지 않는다.
