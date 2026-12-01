# 미니 모드(보기 전용) — Safari (2026-12-01)

> Safari(macOS)에는 Document Picture-in-Picture가 없어 「미니 모드」를 못 썼다(국내 데스크톱 약 6%).
> 통화 장면을 캔버스에 그려 **일반 영상 PiP 창**(실시간 스트림)으로 띄우는 「미니 모드(보기 전용)」를 Safari에만 켠다.
> 스파이크: draft PR #281 (`spike/safari-video-pip`, 참고용). 기능: PR #283 `feat/safari-mini-mode`.

## 1. 실제 Safari에서 확인한 것 (사용자, 2026-12-01)

| 항목 | 결과 |
|---|---|
| 캔버스 실시간 스트림 영상이 PiP로 열리는가 | **열림** |
| 다른 앱이 앞에 있어도 계속 움직이는가 | **움직임** (프레임 #2112, 약 22fps, Worker 시계) |
| PiP 창 버튼 | ⏯, ⟲10 · ⟳10. ⏭은 안 보임 |
| ⏯ | **페이지에 들어옴** (스파이크에서 메이트 음성 켜기·끄기로 동작) |
| ⟲10 · ⟳10 (실시간 스트림) | **아무것도 안 들어옴** — Media Session 핸들러·`setPositionState`(유한 길이 흉내)·`seeking`·currentTime 점프 모두 반응 없음(진단 변형 a·b·c). 자동 확인도 같음: 라이브 스트림은 currentTime을 바꿔도 `seeking` 이벤트조차 없음 |
| ⟲10 · ⟳10 (MediaRecorder → MSE 유한 영상, 변형 d) | 들어오지만 **화면이 끊김** — WebKit 녹화기가 약 1초 단위로만 조각을 내서, 지연을 1.2초로 늘려야 끊김이 사라짐(입 모양이 음성보다 늦음) |

→ **결정 (사용자): 부드러움 우선.** 실시간 스트림(24fps)으로 돌리고 MSE 경로는 지웠다. ⏯는 **말하기**로 쓴다. ⟳10은 실시간
스트림에서 들어오지 않았지만 들어올 수도 있으니 **쓰다듬기에 연결해 두고**, 실제로 동작한 뒤에만 안내 줄에 보인다(§3).

## 2. 무엇을 하나

```
메이트 WebGL 캔버스 ─stepFrame(now)─▶ 2D 캔버스(320×400 CSS ×2 = 640×800, 24fps) ─captureStream─▶ <video muted playsinline> ─▶ requestPictureInPicture()
     (같은 태스크에서 drawImage)        + 이름·EP·통화 시간·친밀도·대사/말하기 상태·말하는 중·음성 꺼짐(상태만)
                                         + 맨 아래 「⏯ 말하기」 안내 줄
프레임 시계: Worker 타이머 (숨긴 탭의 rAF 정지·타이머 지연을 피함)
```

- **켜지는 곳**: `documentPictureInPicture`가 없고, 캔버스 스트림·영상 PiP가 있고, WebKit(`webkitSetPresentationMode`)이며
  마우스·트랙패드 환경일 때 = 데스크톱 Safari. Chrome·Edge·Firefox 151+는 Document PiP 그대로. Android Chrome·아이폰 Safari는 제외.
  판별: `video-pip.ts` `videoPipChosen`, 화면 공통: `mini-mode.ts` `miniModeKind()`.
- **언제 만들고 언제 버리나**: 포인터나 포커스가 독 근처에 오면 준비(2fps·정지 이미지, 영상에 프레임이 있어야 PiP가 열림) →
  버튼을 누르면 클릭 안에서 바로 PiP 요청 → 열린 동안 24fps·모델 외부 구동·「보는 중」(음성 유지·PiP 시간 집계) →
  **닫히거나 통화가 끝나면 Worker 시계·스트림 트랙·`<video>`·Media Session 핸들러·모델 외부 구동을 전부 해제**. 준비만 하고 안
  연 것은 독을 떠난 지 15초 뒤 해제. 원본 `<video>`는 통화 무대 안, 방 그림 뒤(160×200).

## 3. PiP 창 버튼

| Safari 버튼 | 들어오는 길 | 여기서 하는 일 |
|---|---|---|
| ⏯ | Media Session `play`/`pause`(둘 다 같은 누름), 영상을 직접 멈추면 그것도 같은 누름(400ms 안 중복은 한 번) | **말하기**: 한 번 = 듣기 시작(그림에 「듣는 중 · 들린 말」), 한 번 더 = 멈추고 보내기. 듣는 동안 아이콘은 ▶, 아닐 때 ⏸ |
| ⟲10 · ⏮ | `seekbackward`·`previoustrack` 핸들러(무동작), 뒤로 `seeking`·currentTime 점프 | 아무것도 안 함. 실시간 스트림이라 화면도 과거로 가지 않음 |
| ⟳10 · ⏭ | `seekforward`·`nexttrack` 핸들러, 앞으로 `seeking`(1초 이상), 재생으로 설명 안 되는 currentTime 앞 점프(3초 이상) | **쓰다듬기**(탭과 같은 함수·쿨다운 1.5초). 실시간 스트림에서는 스파이크 때 들어오지 않았지만 들어올 경우를 위해 연결해 둠 |

- 어느 길로 들어오든 한 번 누름은 한 번(400ms 안 중복 무시). 진단 로그에 「쓰다듬기 ← mediaSession seekforward」, 「쓰다듬기 ← video
  seeking seekforward」, 「쓰다듬기 ← currentTime 점프 seekforward」, 「무동작 ← mediaSession seekbackward」처럼 들어온 길이 남는다.
- 안내 줄은 「⏯ 말하기」만 보이다가, 이 탭에서 ⟳10(또는 ⏭)이 **한 번이라도 실제로 들어오면** 「⏩ 쓰다듬기」가 붙는다.

- 메이트 음성 켜기·끄기는 미니 모드에서 빠지고 탭에서만 한다. 그림의 「음성 꺼짐」 배지는 상태 표시만.
- 음성 인식이 없는 브라우저(또는 통화가 끝나는 중)면 ⏯는 원래대로 메이트 음성 켜기·끄기, 안내 줄은 「⏯ 음성」.
- **⏯ 말하기는 페이지 클릭 없이 Media Session 핸들러에서 음성 인식을 시작한다.** Safari가 이를 허용하는지는 자동으로 확인할 수
  없다 → §7. 허용하지 않으면(그림의 말하기 상자에 권한 오류가 뜨거나 아무 일도 없으면) ⏯를 메이트 음성 켜기·끄기로 되돌린다
  (`videoPipActions`에서 `toggleTalk`를 넘기지 않으면 바로 그 동작, 안내 줄도 「⏯ 음성」으로 바뀜).

## 4. 화면과 문구

| 곳 | Chrome·Edge·Firefox 151+ | Safari | 둘 다 없음 |
|---|---|---|---|
| 통화 독 「화면」 버튼 (좁으면 「추가 도구」) | 미니 모드로 띄우기 | **미니 모드(보기 전용)로 띄우기** / 닫기. 툴팁 「미니 모드(보기 전용) · 작은 창에서는 보기만 할 수 있어요. 창 버튼의 뜻은 창 아래에 적혀 있어요」 | 흐리게, 「미니 모드는 Chrome·Edge·Safari에서 쓸 수 있어요」 |
| 열려 있는 동안 통화 화면 알림 | — | 「작은 창에서는 보기만 할 수 있어요. 창 버튼의 뜻은 창 아래에 적혀 있어요」 | — |
| 스크린리더 | — | 「미니 모드(보기 전용)를 열었어요 / 닫았어요」 (`role=status`) | — |
| 설정 「미니 모드」 | 말풍선·창 크기 | 안내 「Safari에서는 미니 모드(보기 전용)로 열려요. …창 크기는 창 모서리를 끌어 바꿔요.」, **말풍선 켜짐**, 창 크기 꺼짐 | 둘 다 꺼짐 + 안내 |
| 서비스 투어 3단계 | 「…미니 모드를 켜면…」 | 「공부할 때도, 작업할 때도! Safari에서는 미니 모드가 보기 전용 작은 창으로 열려 메이트를 곁에 둘 수 있어요.」 | 「…미니 모드는 Chrome·Edge·Safari에서 쓸 수 있어요.」 |

PiP 그림 안: 이름·EP·통화 시간, 친밀도 단계·막대, 최신 대사(2줄, 넘치면 「…」), 답장 오는 중 점 3개, 「말하는 중」 막대,
「음성 꺼짐」 배지(상태 표시만 — 음성 켜기·끄기는 탭에서), 말하기 상태 상자(「듣는 중 · 들린 말」), 맨 아래 「⏯ 말하기」 안내 줄. 얼굴(눈·입)은 덮지 않는다.

## 5. 개발용 스위치 (개발 서버에서만, 운영 빌드에는 없음)

- `?safariPip=debug` — 진단 패널(미리보기, 그린·숨김 프레임, 1초마다 그리기·표시·디코드·누락 fps, 최근 16줄)과 그림 안
  `live · #N`. 준비 중에도 실모델을 24fps로 그림. 로그 전부는 Web Inspector 콘솔 `[미니 모드]`: video 이벤트, Media Session 호출.
  **±10·트랙 버튼(`seekbackward`·`seekforward`·`seekto`·`previoustrack`·`nexttrack`)도 듣기만 하고 기록한다**(「mediaSession:
  seekforward (동작 없음)」) — 언젠가 Safari가 보내면 쓰다듬기를 다시 붙일 수 있는지 볼 수 있게.
- `?safariPip=debug,v1`~`v4` — PiP 창 버튼 시험(실제 Safari, 2026-12-01: ⟳10이 실시간 스트림에서 무반응 → ±10을 없애고 싶음).
  v1: ±10·타임라인 핸들러(`seekbackward`·`seekforward`·`seekto`) null, ⏯만, metadata 없음 / v2: v1 + ⏮(무동작)·⏭(쓰다듬기) /
  v3: v2 + metadata(메이트 이름, 「CAPSULE」)·playbackState / v4: v3 + video `disableRemotePlayback`·`controlsList`·`x-webkit-airplay="deny"`.
  PiP를 열면 패널에 「버튼 변형 v2: play·pause·previoustrack·nexttrack …」이 남고, ⏭를 누르면 「쓰다듬기 ← mediaSession nexttrack」.
- `?safariPip=force` — Chrome 등에서도 이 모드(시험용, `force,debug` 가능).
- `?safariPip=0` — 끄기.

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

## 7. 실제 Safari 확인 (사용자) — ⏯ 말하기

mock 서버: `VITE_DATA_SOURCE=mock npx vite --host 127.0.0.1 --port 5253 --strictPort` (Orca 터미널에 떠 있음)

시험 주소: `http://127.0.0.1:5253/?safariPip=debug` → 채린 「연결」 → (처음이면 탭의 마이크 버튼을 한 번 눌러 마이크·음성 인식 권한을
허용해 두면 좋음) → 독 「미니 모드(보기 전용)로 띄우기」

1. **탭이 보이는 채로** PiP의 ⏯ → 그림에 「듣는 중 · 말해 보세요…」가 뜨는가. 말한 뒤 ⏯ 한 번 더 → 「보내는 중」 → 채린의 답이 뜨는가.
   패널 로그에 `mediaSession: pause` 또는 `video pause → pause`가 남는다.
2. **다른 앱을 전체 화면으로 둔 채** 같은 순서 → 같은 결과인가(Safari가 숨긴 페이지에서 음성 인식을 허용하는지).
3. 실패하면 그림의 말하기 상자(또는 탭의 알림)에 뜬 문구, 권한 창이 떴는지, 패널 로그를 알려 주세요. → ⏯를 메이트 음성
   켜기·끄기로 되돌린다.
4. ⟳10을 눌러 채린이 반응하는지, 패널에 「쓰다듬기 ← …」가 남고 그림 아래에 「⏩ 쓰다듬기」가 붙는지. ⟲10은 화면이 그대로인지(「무동작 ← …」).
5. 닫거나 통화를 끝낸 뒤 패널이 「스트림 없음」인가, 활동 상태 보기에서 Safari CPU가 내려가는가.

진단 없는 실제 모습: `http://127.0.0.1:5253/?safariPip=0` 으로 같은 순서.

## 8. 남은 위험

1. **⏯ 말하기가 Safari에서 막힐 수 있다**(페이지 클릭 없는 음성 인식, 숨긴 페이지의 마이크) — §7에서 확인, 막히면 ⏯ = 음성으로 되돌림.
2. 메이트 음성 켜기/끄기는 미니 모드에서 못 한다(탭에서만). 쓰다듬기는 Safari가 ⟳10을 보내 줄 때만 된다.
3. 열려 있는 동안 메인 화면 모델도 24fps로 그려진다(외부 구동). 15fps보다 CPU가 조금 더 든다.
4. 숨긴 탭에서 세션 동기화·카메라 판정 타이머는 느려진다. PiP 시간은 집계된다.
5. 서버 에피소드 배경이 CORS 없이 다른 도메인에서 오면 배경을 빼고 그린다 — 운영 이미지 호스트 CORS 확인 필요.
6. 실제 TTS 음성은 머지 뒤 실서버에서 확인(mock은 신호음).

## 9. 파일

| 파일 | 내용 |
|---|---|
| `src/features/mates/video-pip.ts` | 판별, 문구, ⏯ 매핑(`videoPipActions`), 캔버스→실시간 스트림→영상→PiP 컨트롤러와 해제, 개발 스위치 |
| `src/features/mates/video-pip-scene.ts` | PiP 한 프레임(장면·말하기 상자·버튼 안내 줄) |
| `src/features/mates/use-video-pip.ts` | 통화 화면 훅: 독 근처 준비·닫히면 해제·알림·피드 |
| `src/features/mates/mini-mode.ts` | `miniModeKind()` — 설정·투어가 쓰는 공통 판별 |
| `src/features/mates/components/VideoPipDiagnostics.tsx` | `?safariPip=debug` 진단 패널 |
| `src/features/live2d/*`, `src/features/mate-render/*` | `setExternalFrames` / `stepFrame` (기본 꺼짐) |
| `src/features/mates/document-pip.ts` | 「지원 안 함」 문구, `miniWindowOpen()`(서버 PiP 시간), 열려 있으면 「보는 중」 |
| `src/features/mates/use-push-to-talk.ts` | `videopip` 누름(⏯): 탭이 숨겨져도·창이 흐려져도 끊지 않음 |
| `src/pages/ConnectionPage.tsx`, 설정 패널, 투어 | 버튼·알림·문구 |
| `scripts/check-video-pip.mjs`, `scripts/spike-video-pip-bench.mjs`, `tests/video-pip.test.ts`, `tests/service-tour.test.ts` | 확인·벤치·테스트 |
