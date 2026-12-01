# 메이트 추가 체크리스트

프런트가 가진 메이트별 설정은 `src/features/mates/mate-registry.ts`의 `MATES` 한 곳에 모여 있다(2026-12-01). 새 메이트는 **레지스트리 항목 1개 + 에셋 파일**로 추가한다. 서버가 보내는 값(메이트 목록·id·세계관/에피소드·친밀도 단계 이름·페르소나 프롬프트)은 계속 서버가 기준이다.

## 1. 레지스트리 항목 (`mate-registry.ts`)

`MATES`에 항목을 하나 넣는다. 배열 순서가 홈 카드·내 메이트 순서다.

| 필드 | 내용 |
|---|---|
| `id` | 프런트 키(소문자 slug). 라우트 `/mates/<id>`, `public/voice/tap/<id>/`, `src/assets/worlds/<id>/` 폴더 이름 |
| `profile` | 화면 문구: 이름·한 줄 소개·내 역할·인트로·첫 대사·끊기 대사·관계 태그·통화 머리 문구(`callTag`)·연령 등급·손글씨 폰트(`handwriting`, `handwriting.ts`에 선언된 것) |
| `serverNames` | 이 메이트로 매핑할 서버 이름. 첫 번째는 자기 이름(같은 메이트로 매핑되는 서버 카드가 여럿이면 앞 이름이 이김) |
| `stills` | `src/assets/characters/` 아래 정지 그림 폴더 이름 |
| `color` | `{ hue }`: 225–320 사이, 기존 메이트(채린 ~255°, 서도현 230°)와 `MATE_FALLBACK_HUES`(284·298·312)를 피해서. `'brand'`는 브랜드 메이트(채린) 전용 |
| `lines` | 고정 대사 13개(인사·복귀·조용함·칭찬·모름·작별·자리 비움/복귀·휴식 시작/끝·목표 완료·포기·응원) |
| `local` | 로컬 mock 전용: 캐릭터 id(990303처럼 겹치지 않게), 서버 이름, 답장/마무리 대사 키, 답장 문장별 표정, 반응 표정, `local-assets/` 모델 폴더 |

항목을 넣으면 `npm run typecheck`가 아래 두 표에 그 메이트가 없다고 알려 준다(화면 하나에서만 쓰는 문구라 그 화면 청크에 둔다):

- `src/features/mates/mate-tap.ts` `TAP_LINES`: 통화 화면 탭 대사(에피소드 5개 × 7줄, `[표정, 대사]`).
- `src/features/records/mate-comment.ts` `MATE_VOICES`: 내 기록 코멘트 말투(`chaerinVoice`처럼 `MateVoice`를 하나 만들어 등록).

선택: `src/features/mates/mate-world-samples.ts` `WORLDS`(개발·로컬 mock 전용 세계관 예시, 없으면 세계관 예시 없음).

선택: 레지스트리 `worldFigure`(세계관 상세 창의 인물 크기·위치, `outfit`=서버 의상 그림 / `still`=번들 전신 그림). 생략하면 채린 기준값. 그림이 허리 위에서 잘려 있으면 잘린 밑단이 칸 아래로 나가도록 키우고 내린다(서도현 참고).

## 2. 에셋 파일

| 위치 | 파일 | 만드는 법 |
|---|---|---|
| `src/assets/characters/<stills>/` | `<stills>-{card,hero,avatar,full}.webp`, `renders.json` | `scripts/render-mate-stills.mjs` (채린 정지 그림과 같은 뷰) |
| `src/assets/characters/<stills>/record/` | `laugh.webp`, `happy.webp`, `record.json` | `scripts/render-record-stills.mjs` (스크립트의 메이트 목록에 한 줄 추가) |
| `public/voice/tap/<id>/` | `EP01-1.mp3` … `EP05-7.mp3` (35개) | 탭 대사마다 메이트 목소리로 생성. 대사를 바꾸면 mp3도 다시 |
| `src/assets/worlds/<id>/` (선택) | `ep0N-{landscape,portrait}.webp`, `world-bg-manifest.json` | 세계관 예시 배경(1600×1200 / 1200×1600) |
| `local-assets/<local.modelFolder>/` | v2 모델 번들(`model/`, `engine/`) | 커밋하지 않음. 로컬 mock에서만, 개발 서버가 자동으로 마운트(`server/local-assets.ts`) |

`npm test`의 `tests/mate-registry.test.ts`가 필수 필드·중복·에셋 파일·폴백을 확인한다.

## 3. 백엔드에 요청할 것

- 11 `/home` `mates[]`·로그인 메이트 목록에 등록: id, 이름(`serverNames`의 하나와 같게), 카드 이미지, `ageRating`, 공개 전이면 `comingSoon`.
- 31 메이트 상세: 소개(`oneLiner`)·세계관 문구·내 역할·인트로.
- v2 모델 필드(`docs/MATE_MODEL_V2_CONTRACT.md`): 모델 json·엔진·플레이어·반응표 URL, 표정 이름(`live2d_expressions.name`, 반응 18 이벤트용).
- 50 에피소드(세계관 5개): 제목·장소·의상·배경·해금 단계. 친밀도 단계 이름.
- 페르소나(시스템 프롬프트·키워드 북), 마무리 대사(22·23 보고서), TTS 목소리(28 `tts`).

## 4. 그 밖에 (선택)

- UI 검토 시나리오: `src/features/review/catalog.ts`에 `mate-detail-<id>`·`connection-active-<id>`처럼 추가.
- 브랜드 메이트(로그인·졸음·출석·온보딩 그림, 브랜드 캡슐 색)는 채린(`BRAND_MATE_ID`)이다. 새 메이트로 바꾸지 않는다.
