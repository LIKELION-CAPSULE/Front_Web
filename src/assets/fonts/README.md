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

## 나눔손글씨 펜 = Nanum Pen Script (`nanum-pen/`) — 채린의 손글씨

- 용도: 채린이 남기는 말(연결 기록의 마무리 한마디, 내 기록 상단 한마디, 기록 카드의 한마디).
- 원본: [Google Fonts `ofl/nanumpenscript`](https://github.com/google/fonts/tree/main/ofl/nanumpenscript)(원본 TTF SHA-256 `6f0d1ab29c7894010dc88831fb7a0a51edb79136e450344183de5b1a8b52bd43`). Copyright (c) 2010 NHN Corporation; Sandoll Communications 디자인. SIL OFL 1.1, **Reserved Font Name(Nanum, NanumPen 등)이 있어** 수정본에는 그 이름을 쓸 수 없다. 그래서 직접 서브셋하지 않고 **Google Fonts가 배포하는 woff2 조각을 그대로(바이트 변경 없이) 받아** 자체 호스팅한다(93조각, 합계 1.28 MB, 각 조각의 출처 URL·SHA-256은 `slices.json`). CSS의 `unicode-range`는 Google이 선언한 값 그대로다. `@font-face`의 이름 `Capsule Hand Nanum Pen`은 CSS 안 별칭일 뿐 파일을 바꾸지 않는다. [OFL 원문](../../../public/licenses/NanumPenScript-OFL.txt).
- 글리프: 한글 11,172자 전부. **없는 글자: 「」 … · — ♥** (→ HandText가 화면에서만 `...` `“ ”` `-`로 대신 그림, 원문은 그대로).

## Poor Story (`poor-story/`) — 서도현의 손글씨

- 용도: 서도현이 남기는 말(같은 세 자리).
- 후보 4종 비교(Nanum Brush Script · Poor Story · Gamja Flower · Single Day)에서 가장 덤덤하고 곧은 글씨라 고름: 무뚝뚝한 남자 소꿉친구. 근거·시트는 PR 본문.
- 원본: [Google Fonts `ofl/poorstory`](https://github.com/google/fonts/tree/main/ofl/poorstory)(원본 TTF SHA-256 `831ab87f7b5463f9cd83ac249bf386816f3a478f1d226427c88cac907adb7ee2`). Copyright (c) YoonDesign Inc. SIL OFL 1.1, Reserved Font Name 없음. 위와 같은 방식으로 Google의 woff2 조각 92개(합계 464 KB)를 그대로 자체 호스팅. [OFL 원문](../../../public/licenses/PoorStory-OFL.txt).
- 글리프: 한글 11,172자 전부. **없는 글자: 「 」 —** (`…` `·`는 있음) → HandText가 `“ ”` `-`로 대신 그림.

## 로딩 구조

- 갈무리: `src/styles/pixel-font.css`(+ `fonts/pixel-font-faces.css`)를 그 라벨을 그리는 컴포넌트(StageDialogueBox, AttendancePath, MateWorldTile, CapsuleRecordCard)가 가져온다. 라벨이 없는 화면에는 CSS도 폰트도 없다.
- 손글씨: 서체마다 CSS(`src/styles/fonts/hand-*.css`, 약 90개 @font-face)를 **그 서체가 필요한 순간에만 동적 import**(`handwriting-fonts.ts`)하고, 그 줄의 글자가 속한 조각만 받는다(한 줄 약 40–110 KB). 폰트가 준비되기 전에는 그 줄을 숨기고(`data-hand-pending`), 1.5초 안에 못 받으면 보통 글꼴로 둔다. 레이아웃이 튀지 않도록 `font-display: swap`에 더해 준비 전에 글자를 보이지 않게 하는 방식을 택했다.
- 파일은 `/assets/…`로 해시되어 나가므로 `vercel.json`의 `immutable` 캐시를 그대로 받고, `vite.config.ts`의 `assetsInlineLimit`로 woff2는 CSS에 인라인되지 않는다.
