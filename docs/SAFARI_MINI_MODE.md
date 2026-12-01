# 미니 모드(보기 전용) — Safari (2026-12-01)

> Safari(macOS)에는 Document Picture-in-Picture가 없어 「미니 모드」를 못 썼다(국내 데스크톱 약 6%).
> 통화 장면을 캔버스에 그려 **일반 영상 PiP 창**으로 띄우는 「미니 모드(보기 전용)」를 Safari에만 켠다.
> 스파이크: draft PR #281 (`spike/safari-video-pip`, 참고용으로 그대로 둠). 기능: `feat/safari-mini-mode`.

## 1. 실제 Safari 확인 결과 (사용자, 2026-12-01, 스파이크)

| 항목 | 결과 |
|---|---|
| 캔버스 스트림 영상이 PiP로 열리는가 | **열림** |
| 다른 앱이 앞에 있어도 계속 움직이는가 | **움직임** (프레임 #2112, 약 22fps, Worker 시계) |
| PiP 창 버튼 | ⏯ (눌러서 메이트 음성 켜기·끄기 동작), **±10초 이동(⟲10 · ⟳10)**. ⏭은 안 보임 |
| 메이트 음성 | mock은 신호음(정상). **실제 TTS는 머지 뒤 실서버에서 확인 필요** |

→ 사용자 결정: 정식 기능으로 낸다.

## 2. 무엇을 하나

```
메이트 WebGL 캔버스 ──stepFrame(now)──▶ 2D 캔버스(320×400 CSS ×2 = 640×800, 15fps) ──captureStream──▶ <video muted playsinline>
          (같은 태스크에서 drawImage)        + 이름·EP·통화 시간·친밀도·대사/말하기 상태·말하는 중·음성 꺼짐                    └─▶ requestPictureInPicture()
                                             + 맨 아래 「⟲10 말하기 · ⏯ 음성 · ⟳10 쓰다듬기」 안내 줄
프레임 시계: Worker 타이머 (숨긴 탭의 rAF 정지·타이머 지연을 피함)
```

- **켜지는 곳**: `documentPictureInPicture`가 없고, 캔버스 스트림·영상 PiP가 있고, WebKit(`webkitSetPresentationMode`)이며
  마우스·트랙패드 환경(`(hover: hover) and (pointer: fine)`)일 때 = 데스크톱 Safari. Chrome·Edge·Firefox 151+는 Document PiP
  그대로. Android Chrome(영상 PiP는 있으나 시험 안 함)·아이폰 Safari는 제외. 판별: `video-pip.ts` `videoPipChosen`,
  화면들 공통: `mini-mode.ts` `miniModeKind()` → `document | video | none`.
- **언제 만들고 언제 버리나** (자원):
  - 포인터나 포커스가 **독 근처에 오면** 스트림을 준비(영상에 프레임이 있어야 PiP가 열림, 2fps·정지 이미지).
  - 버튼을 누르면 **클릭 안에서 바로** PiP 요청(사용자 활성화 유지). 준비 전이면 첫 프레임이 오자마자 요청하고, Safari가
    거절하면 「미니 모드를 열지 못했어요. 한 번 더 눌러 주세요」.
  - 열린 동안: 15fps, 모델은 외부 구동(자기 루프 멈춤), 연결은 「보는 중」(음성 유지·PiP 시간 집계).
  - **닫히면 전부 해제**: Worker 시계, 스트림 트랙, `<video>`(페이지에서 제거), Media Session 핸들러, 모델 외부 구동.
    통화가 끝나거나 화면을 떠나도 같음. 준비만 하고 안 연 스트림은 독을 떠난 지 15초 뒤 해제.
  - 원본 `<video>`는 통화 무대 안, 방 그림 **뒤**에 둔다(160×200). Safari는 페이지에 있는 영상만 재생·PiP하는 것으로 보고
    숨기지 않았다(스파이크에서는 진단 패널에 보이게 두고 확인함 → **아래 재확인 1번**).

## 3. PiP 창 버튼

Safari가 그리는 버튼은 미디어 버튼이라 모양을 바꿀 수 없다. 그래서 창 그림 맨 아래 줄에 뜻을 적는다.

| Safari 버튼 | Media Session 동작 | 여기서 하는 일 |
|---|---|---|
| ⏯ | `play` / `pause` (영상을 직접 멈추면 그것도 같은 버튼으로 봄) | 메이트 음성 켜기 / 끄기 (그림의 「음성 꺼짐」 배지가 바뀜) |
| ⟲10 | `seekbackward` (영상을 직접 되감으면 `seeking`으로 봄) | **말하기**: 한 번 = 듣기 시작, 한 번 더 = 멈추고 보내기. 듣는 동안 그림의 대사 자리에 「듣는 중 · 들린 말」 |
| ⟳10 | `seekforward` | 쓰다듬기 (탭과 같은 짧은 반응) |
| (마이크·카메라·끊기 버튼이 보이는 Safari라면) | `togglemicrophone` / `togglecamera` / `hangup` | 말하기 / 카메라 켜기·끄기 / 탭의 「연결을 끊을까요?」 열기(조용히 끊지 않음) |

- 화상회의 버튼(`togglemicrophone` 등)은 Chrome의 PiP용 API다. Safari가 이 영상에 보여 주는지는 **재확인 2번**.
  보이지 않으면 ±10초 버튼 매핑만 쓴다(지금 그림의 안내 줄도 이것 기준).
- **말하기는 페이지 클릭 없이** PiP 버튼에서 음성 인식을 시작한다. Safari가 이를 허용하는지는 자동으로 확인할 수 없다
  → **재확인 3번**. 막히면 그림에 「말하기」 알림(권한 오류 문구)이 뜬다. 그 경우 이 매핑은 빼고(⟲10 안내도 뺌) 다시 낸다.
- 음성 인식이 없는 브라우저면 ⟲10에 아무것도 걸지 않고 안내 줄에서도 「말하기」를 뺀다.

## 4. 화면과 문구

| 곳 | Chrome·Edge·Firefox 151+ | Safari | 둘 다 없음 |
|---|---|---|---|
| 통화 독 「화면」 버튼 (좁으면 「추가 도구」) | 미니 모드로 띄우기 | **미니 모드(보기 전용)로 띄우기** / 닫기. 툴팁 「미니 모드(보기 전용) · 작은 창에서는 보기만 할 수 있어요. 창 버튼의 뜻은 창 아래에 적혀 있어요」 | 흐리게, 「미니 모드는 Chrome·Edge·Safari에서 쓸 수 있어요」 |
| 열려 있는 동안 통화 화면 알림 | — | 「작은 창에서는 보기만 할 수 있어요. 창 버튼의 뜻은 창 아래에 적혀 있어요」 | — |
| 스크린리더 | — | 「미니 모드(보기 전용)를 열었어요 / 닫았어요」 (`role=status`) | — |
| 설정 「미니 모드」 | 말풍선·창 크기 | 안내 「Safari에서는 미니 모드(보기 전용)로 열려요. …창 크기는 창 모서리를 끌어 바꿔요.」, **말풍선 켜짐**, 창 크기 꺼짐 | 둘 다 꺼짐 + 안내 |
| 서비스 투어 3단계 | 「…미니 모드를 켜면…」 | 「공부할 때도, 작업할 때도! Safari에서는 미니 모드가 보기 전용 작은 창으로 열려 메이트를 곁에 둘 수 있어요.」 | 「…미니 모드는 Chrome·Edge·Safari에서 쓸 수 있어요.」 |

PiP 그림 안: 이름·EP·통화 시간, 친밀도 단계·막대, 최신 대사(2줄, 넘치면 「…」), 답장 오는 중 점 3개, 「말하는 중」 막대,
「음성 꺼짐」 배지, 말하기 상태 상자, 맨 아래 버튼 안내 줄. 얼굴(눈·입)은 덮지 않는다.

## 5. 개발용 스위치 (개발 서버에서만, 운영 빌드에는 없음)

- `?safariPip=debug` — 진단 패널(미리보기·그린 프레임·숨김 동안 프레임·버튼 로그)과 그림 안 `live · #N` 줄. 준비 중에도 실모델을 그림.
- `?safariPip=force` — Chrome 등 Document PiP 브라우저에서도 이 모드를 씀(시험용). 함께: `?safariPip=force,debug`.
- `?safariPip=0` — 끄기(탭에 기억된 값 지움).

### 5-1. ±10초 버튼 진단 변형 (2026-12-01, 실제 Safari에서 ⟲10·⟳10을 눌러도 반응 없음)

`?safariPip=debug,<변형>` — 진단 패널(최근 16줄)과 Web Inspector 콘솔(`[미니 모드 <변형>]`, 전부)에 video 이벤트
(seeking·seeked·ratechange·pause·play·playing·waiting·durationchange…와 currentTime/duration/rate), 설명 안 되는
currentTime 점프, 모든 Media Session 호출(`mediaSession: …`)이 남는다.

| 변형 | 무엇을 바꾸나 | 동작하면 보이는 줄 |
|---|---|---|
| `a` | 지금 그대로 (seekbackward/seekforward 핸들러 + video `seeking`) | `mediaSession: seekbackward` 또는 `video seeking → …` |
| `b` | + `mediaSession.setPositionState({ duration: 86400, position, playbackRate: 1 })`, `seekto` 핸들러 | `b: setPositionState 켬`, `mediaSession: seekto …` 또는 `mediaSession: seek…` |
| `c` | + 재생으로 설명 안 되는 currentTime 점프(3초 이상)를 버튼으로 처리 | `currentTime 점프 …` → `currentTime 점프 → seek…` |
| `d` | 라이브 스트림 대신 MediaRecorder → Media Source Extensions(길이 86400초, 탐색 가능). 화면이 0.5초쯤 늦음 | `d: MSE 시작 …`, `d: 첫 조각 붙임, duration=86400`, 버튼에 `seeking (…)` → `video seeking → seek…` |

자동 확인(Chrome·Playwright WebKit, PiP 버튼은 못 누르므로 `currentTime`을 바꿔 흉내): 라이브 스트림(a·b·c)은 currentTime을
바꿔도 **seeking 이벤트조차 없음** — Safari 버튼이 반응 없던 것과 맞는다. `d`는 WebKit에서 1초 안에 재생되고 currentTime
변경이 `seeking`으로 잡힌다(PiP가 열린 Chrome에서는 `video seeking → seekforward`로 매핑까지 확인).

## 6. 근거 — 스파이크 자동 측정 (2026-12-01, macOS 27.2, Playwright WebKit 26.6 / Chrome 158, headless)

재현: `PLAYWRIGHT_MODULE=… node scripts/spike-video-pip-bench.mjs both out.json` (합성 장면 벤치),
`node scripts/check-video-pip.mjs http://127.0.0.1:5253 chrome|webkit <shots>` (실제 통화 화면·실제 채린 모델, 지금 기능 기준으로 갱신됨).

### 6-1. 기능 지원

| 항목 | Playwright WebKit 26.6 | Chrome 158 | 비고 |
|---|---|---|---|
| `canvas.captureStream` / `requestFrame` | 있음 / 있음 | 있음 / 있음 | |
| `video.requestPictureInPicture` / `pictureInPictureEnabled` | 있음 / true | 있음 / true | |
| `webkitSetPresentationMode` | 있음 (`webkitSupportsPresentationMode('picture-in-picture')` = **false**) | 없음 | |
| `documentPictureInPicture` | 없음 | 있음 | Chrome은 지금처럼 Document PiP |
| Media Session · `requestVideoFrameCallback` · OffscreenCanvas(WebGL) | 모두 있음 | 모두 있음 | |
| WebGL `preserveDrawingBuffer` 기본값 | false | false | |

### 6-2. 측정 결과

| 질문 | WebKit | Chrome | 판단 |
|---|---|---|---|
| WebGL 캔버스를 **같은 태스크**에서 `drawImage` | 정상 (초록 255) | 정상 | ✅ 외부 구동 + 즉시 복사로 해결 |
| 다음 프레임 뒤에 `drawImage` | **빈 화면** (0,0,0,0) | **빈 화면** | 그래서 자체 루프 캔버스를 그냥 읽으면 안 됨 |
| 실제 통화 화면에서 채린 v2 모델 복사 (`pipLive=1`) | 됨 (`live`, 2초에 48프레임 = 24fps) | 됨 (`live`) | ✅ 스크린샷 확인 |
| 캔버스 스트림 → `<video>`에 프레임 도착 (rVFC) | 55/55 (auto·manual 모두) | 58~60/60 | ✅ |
| `video.play()` 프라미스 | 3초 안에 끝나지 않음 | 끝나지 않음 | **절대 await 하지 않음** (코드 반영) |
| PiP 요청 (스트림 영상, 클릭 안) | `NotSupportedError` | **열림** (`pictureInPictureElement` = VIDEO, 3초에 72프레임) | WebKit 결과는 아래 이유로 판단 불가 |
| PiP 요청 (일반 mp4 파일 영상) | `NotSupportedError` | 열림 | **Playwright WebKit 빌드는 PiP 자체가 없음** → Safari 판단 근거가 못 됨 |
| 숨긴 탭에서 시계 (rAF / setInterval / Worker) | 측정 불가 | 측정 불가 | headless는 다른 탭을 앞에 둬도 `visible`로 남음 |
| 합성 1프레임 메인 스레드 시간 (합성 장면) | 0.02~0.23ms | 0.05~0.16ms | 무시할 수준 |
| 합성 1프레임 메인 스레드 시간 (실제 앱, 모델 step 포함) | 0.42ms | 0.37ms | 무시할 수준 |
| GPU까지 강제로 기다리면 (`getImageData` 1회) | 17~103ms | 42~88ms | 실제 비용은 GPU/합성 쪽 → **픽셀을 읽어 오면 안 됨** |

### 6-3. CPU (브라우저 전체 프로세스 합, 코어 1개 대비 %, 6초씩)

측정 PC에 다른 작업이 돌고 있어 **흔들림이 크다**(같은 조건 반복에서 ±10%p). 경향만 본다.

| 조건 (×2 해상도) | WebKit | Chrome |
|---|---|---|
| 빈 페이지 | 2.7 | 0.3~1 |
| 모델만 30fps (지금 통화 화면과 비슷) 320×400 | 4.5 | 3.7~11.5 |
| + 합성·스트림 15fps, 320×400 | 7.7 | 5~15.5 |
| + 합성·스트림 24fps, 320×400 | 22.5 | 8~22 |
| + 합성·스트림 30fps, 320×400 | 34.8 | 9~29 |
| + 합성·스트림 15/24/30fps, 480×600 | 43 / 35 / 41 (흔들림 큼) | 5.5~16 / 8~46 / 26~37 |

- 결론: 비용은 **fps에 거의 비례**하고 크기 차이는 작다. 출시한다면 **15fps, 320×400 ×2(640×800)** 가 기본값으로 적당하다(모델만 그릴 때보다 코어의 몇 % 더).
- 실제 Safari 값은 활동 상태 보기(「Safari 웹 콘텐츠」 + 「GPU」)로 확인해야 한다.

## 7. 실제 Safari 재확인 (사용자)

mock 서버: `VITE_DATA_SOURCE=mock npx vite --host 127.0.0.1 --port 5253 --strictPort` (Orca 터미널에 떠 있음)

1. Safari에서 `http://127.0.0.1:5253/?safariPip=debug` → 채린 「연결」. **진단 없이 실제 모습**은 `?safariPip=0`으로 연 뒤 같은 순서.
2. 독 「미니 모드(보기 전용)로 띄우기」 → **PiP가 열리는가**(원본 영상을 방 그림 뒤로 숨긴 뒤에도). 안 열리면 패널 로그의 `열기 실패: …`를 알려 주세요.
3. PiP 위에 마우스를 올려 **보이는 버튼**을 적어 주세요: ⏯, ⟲10/⟳10 말고 마이크·카메라·끊기 버튼이 있는가.
4. **⟲10 (말하기)**: 다른 앱을 앞에 둔 채 누르고 말한 뒤 한 번 더 → 그림에 「듣는 중 · …」이 뜨고 채린이 답하는가. 마이크 권한
   창이 뜨거나 「말하기」 오류가 뜨면 그대로 알려 주세요(그러면 이 매핑은 뺍니다).
5. **⟳10 (쓰다듬기)**: 채린이 짧게 반응하는가(대사·표정).
6. **⏯**: 「음성 꺼짐」 배지가 바뀌는가. (mock 음성은 신호음. 실제 TTS는 머지 뒤 실서버에서 한 번 더.)
7. **닫기**: PiP를 닫은 뒤 진단 패널이 「스트림 없음」으로 바뀌는가(자원 해제). 활동 상태 보기에서 Safari CPU가 내려가는가.
8. 다른 앱을 앞에 두고 1분 → 계속 움직이는가(패널 「마지막 숨김」의 fps가 15 안팎).

## 8. 남은 위험

1. 원본 영상을 방 그림 뒤로 숨긴 것 — 스파이크와 다르다. 재확인 2번에서 안 열리면 보이는 작은 미리보기로 되돌린다.
2. 말하기를 PiP 버튼에서 시작하는 것(페이지 클릭 없음) — Safari 허용 여부 미확인(재확인 4번).
3. 열려 있는 동안 메인 화면 모델도 15fps로 그려진다(외부 구동). 탭을 보면서 PiP도 열어 두면 메인 화면이 덜 부드럽다.
4. 숨긴 탭에서 세션 동기화·카메라 판정 타이머는 느려진다(Document PiP처럼 창으로 옮길 수 없음). PiP 시간은 집계된다.
5. 서버 에피소드 배경이 CORS 없이 다른 도메인에서 오면 배경을 빼고 그린다 — 운영 이미지 호스트 CORS 확인 필요.
6. 실제 TTS 음성·⏯와 Safari 「지금 재생 중」의 관계는 실서버에서 확인.

## 9. 파일

| 파일 | 내용 |
|---|---|
| `src/features/mates/video-pip.ts` | 판별, 문구, 버튼 매핑(`videoPipActions`), 캔버스→스트림→영상→PiP 컨트롤러와 해제, 개발 스위치 |
| `src/features/mates/video-pip-scene.ts` | PiP 한 프레임(장면·말하기 상자·버튼 안내 줄) |
| `src/features/mates/use-video-pip.ts` | 통화 화면 훅: 독 근처 준비·닫히면 해제·알림·피드 |
| `src/features/mates/mini-mode.ts` | `miniModeKind()` — 설정·투어가 쓰는 공통 판별 |
| `src/features/mates/components/VideoPipDiagnostics.tsx` | `?safariPip=debug` 진단 패널 |
| `src/features/live2d/*`, `src/features/mate-render/*` | `setExternalFrames` / `stepFrame` (기본 꺼짐) |
| `src/features/mates/document-pip.ts` | 「지원 안 함」 문구, `miniWindowOpen()`(서버 PiP 시간), 열려 있으면 「보는 중」 |
| `src/features/mates/use-push-to-talk.ts` | `videopip` 누름: 탭이 숨겨져도·창이 흐려져도 끊지 않음 |
| `src/pages/ConnectionPage.tsx`, 설정 패널, 투어 | 버튼·알림·문구 |
| `scripts/check-video-pip.mjs`, `scripts/spike-video-pip-bench.mjs`, `tests/video-pip.test.ts`, `tests/service-tour.test.ts` | 확인·벤치·테스트 |
