# Safari 미니 모드 스파이크 — video PiP 대체안 (2026-12-01)

> 상태: **스파이크 + 플래그 뒤 프로토타입**. 실사용자에게는 켜지지 않는다(dev·mock 빌드 + `?safariPip=1`일 때만).
> 브랜치 `spike/safari-video-pip`. 결정은 아래 「실제 Safari에서 확인할 3가지」를 본 뒤 내린다.

## 1. 문제

「미니 모드」는 Document Picture-in-Picture(`documentPictureInPicture.requestWindow`)로 통화 화면을 작은 창에 옮긴다
(`src/features/mates/document-pip.ts`, `ConnectionPip.tsx`). Safari(macOS)와 Firefox에는 이 API가 없어서 지금은 버튼이
흐리게 보이고 「미니 모드는 Chrome·Edge에서 쓸 수 있어요」만 뜬다. 국내 데스크톱 Safari는 약 6%다.

## 2. 시도한 방법 — 일반 영상 PiP로 「보기 전용」 미니 모드

```
메이트 WebGL 캔버스 ──stepFrame(now)──▶ 2D 합성 캔버스(320×400 CSS, ×2) ──captureStream──▶ 숨긴 <video muted playsinline>
          (같은 태스크에서 drawImage)        + 이름·EP·시간·친밀도·대사·말하는 중·음성 꺼짐            └─▶ requestPictureInPicture()
                                                                                                        (Safari 구형: webkitSetPresentationMode)
프레임 시계: Worker의 setInterval (숨긴 탭의 rAF는 멈추고 페이지 타이머는 느려지므로)
버튼: Media Session — ⏯ = 메이트 음성 켜기/끄기, ⏭ = 쓰다듬기
```

- **모델 복사**: Pixi(Cubism)·v2 플레이어 모두 `preserveDrawingBuffer: false`다. 벤치에서 다음 프레임에 읽으면 빈 화면이었다(아래 표). 그래서 PiP가 열려 있는 동안은 모델의 자체 루프를 멈추고, 합성 루프가 `stage.stepFrame(now)`로 한 프레임을 그린 **바로 그 태스크에서** `drawImage`한다(`setExternalFrames` / `stepFrame`, `live2d-stage.ts`·`AlivingRenderer.ts`). 숨긴 탭에서도 이 방식이면 rAF 없이 그린다.
- **닫혀 있을 때**: 영상에 프레임이 있어야 PiP를 열 수 있어서, 스트림을 2fps로 데워 둔다(정지 이미지). 클릭 안에서 `await` 없이 바로 PiP를 요청한다(사용자 활성화 유지).
- **영상 요소 위치**: Safari가 화면에 안 보이는 영상의 재생을 막을 수 있어서, 진단 패널의 미리보기 칸에 그 `<video>`를 그대로 둔다.

## 3. 근거 — 자동 측정 (2026-12-01, macOS 27.2, Playwright WebKit 26.6 / Chrome 158, headless)

재현: `PLAYWRIGHT_MODULE=… node scripts/spike-video-pip-bench.mjs both out.json` (합성 장면 벤치),
`node scripts/check-video-pip.mjs http://127.0.0.1:5253 chrome|webkit <shots>` (실제 통화 화면·실제 채린 모델).

### 3-1. 기능 지원

| 항목 | Playwright WebKit 26.6 | Chrome 158 | 비고 |
|---|---|---|---|
| `canvas.captureStream` / `requestFrame` | 있음 / 있음 | 있음 / 있음 | |
| `video.requestPictureInPicture` / `pictureInPictureEnabled` | 있음 / true | 있음 / true | |
| `webkitSetPresentationMode` | 있음 (`webkitSupportsPresentationMode('picture-in-picture')` = **false**) | 없음 | |
| `documentPictureInPicture` | 없음 | 있음 | Chrome은 지금처럼 Document PiP |
| Media Session · `requestVideoFrameCallback` · OffscreenCanvas(WebGL) | 모두 있음 | 모두 있음 | |
| WebGL `preserveDrawingBuffer` 기본값 | false | false | |

### 3-2. 측정 결과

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

### 3-3. CPU (브라우저 전체 프로세스 합, 코어 1개 대비 %, 6초씩)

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

## 4. 실제 Safari에서만 확인할 수 있는 것 (사용자 확인 필요)

| # | 확인할 것 | 어떻게 보나 | 실패하면 |
|---|---|---|---|
| 1 | 캔버스 스트림 영상이 Safari PiP로 **열리는가** | 독 버튼 → PiP 창이 뜨는가. 안 뜨면 진단 패널 로그에 `열기 실패: …` | 이 방법 전체 불가 → 출시 안 함 |
| 2 | 다른 탭·다른 앱이 앞에 있을 때 PiP가 **계속 움직이는가** | PiP 오른쪽 위 `#프레임 수`가 오르는지, 표정·시간이 움직이는지. 돌아오면 패널에 `마지막 숨김 Ns → 그림 X · 영상 Y (fps)` | 멈춘 PiP는 없는 것보다 나쁨 → 출시 안 함. `pipCapture=auto`로 한 번 더 시험 |
| 3 | PiP 창에 **어떤 버튼**이 나오고 무엇이 오는가 | ⏯·⏭를 눌러 보고 패널 로그(`mediaSession: pause`, `video pause 이벤트`, `mediaSession: nexttrack`) 확인. 「음성 꺼짐」 배지가 바뀌는지 | 버튼 없이 「보기 전용」으로만 출시 가능 |
| 4 | (부가) CPU·배터리 | 활동 상태 보기에서 PiP 열기 전/후 비교 (24fps, `pipFps=15`) | 15fps로 낮춤 |

배경 지식(확인 전 가설): Safari의 숨긴 페이지는 rAF가 멈추고 페이지 타이머가 느려진다. 그래서 프레임 시계를 Worker 타이머로
돌린다(Worker 메시지는 숨긴 페이지에도 도착하는 것으로 알려져 있음). WebKit이 숨긴 페이지에서 캔버스 캡처 자체를 렌더링 갱신에
묶어 두면 그려도 스트림에 안 나갈 수 있다 — 2번에서 「그림」은 오르는데 「영상」이 안 오르면 이 경우다.

## 5. 불가능한 것

- PiP 창 안에서 **입력·탭 전부**: 채팅 입력, 누르고 말하기, 빠른 답장, 메이트 쓰다듬기(클릭), 대사 스크롤, 링크·버튼. 영상일 뿐이다.
- 창 안 버튼은 브라우저가 정한 미디어 버튼(⏯, 경우에 따라 ⏭/⏮, 닫기·탭으로 돌아가기)뿐이고, 모양·문구를 바꿀 수 없다.
- 창 비율은 영상 비율(320:400)로 고정, 크기는 사용자가 조절(앱이 정할 수 없음).
- 대사는 최대 3줄(넘치면 「…」). 스크린리더가 PiP 속 글을 읽지 못한다(접근성 후퇴).
- 서버 에피소드 배경이 CORS 헤더 없이 다른 도메인에서 오면 캔버스가 오염되므로 배경을 빼고 그라데이션으로 그린다(`crossOrigin='anonymous'`, 실패 시 제외). 운영 이미지 호스트의 CORS 확인 필요.

## 6. Chrome은 그대로인가

- 플래그가 없으면 코드 경로가 **바뀌지 않는다**: 독 버튼은 기존 Document PiP, 모델의 외부 구동 플래그는 기본 꺼짐,
  `isConnectionVisible()`에 더한 값도 기본 false.
- `?safariPip=1`은 **Document PiP가 없는 브라우저에서만** video PiP를 쓴다. Chrome에서도 시험하려면 `?safariPip=force`.
- 운영 빌드(`VITE_DATA_SOURCE=api`)에서는 허용 조건(`import.meta.env.DEV || VITE_DATA_SOURCE === 'mock'`)이 빌드 시 상수 false라 주소에 무엇을 붙여도 꺼져 있다(코드는 통화 화면 청크에 남고, `main.tsx`의 기억 분기는 빠진다).
- 확인(2026-12-01, Chrome, 플래그 없음): 진단 패널 없음, 독 「미니 모드로 띄우기」 → Document PiP 창 열림, video PiP 안 씀.

## 7. 권고

**지금은 출시하지 않는다(조건부).** 구현 비용은 작고(새 파일 3개 + 렌더러 훅 2개) 기존 동작은 건드리지 않지만,
가치 전부가 4장 1·2번(열리는가, 숨겨도 움직이는가)에 달려 있고 이건 실제 Safari에서만 알 수 있다.

- 1·2번 통과 → **Safari 전용 「미니 모드(보기 전용)」로 출시할 가치가 있다.** 15fps 기본, 진단 패널·`pipLive` 제거, 첫 사용 안내 추가.
- 1번 실패, 또는 2번에서 숨기면 멈춤 → **출시 안 함.** 지금의 「Chrome·Edge에서 쓸 수 있어요」 안내 유지.
- 3번(버튼)은 출시 여부를 가르지 않는다. 안 오면 ⏯ 매핑을 빼고 「보기 전용」만.

## 8. UX 제안 (출시할 경우)

- 이름: **「미니 모드(보기 전용)」** — Safari에서만. Chrome·Edge는 지금처럼 「미니 모드」.
- 독 버튼 라벨: 「미니 모드(보기 전용)로 띄우기」 / 열린 뒤 「미니 모드(보기 전용) 닫기」. 툴팁: 「미니 모드(보기 전용)」.
- 처음 열 때 한 번 안내(통화 화면 알림 카드, 4초):
  「Safari에서는 미니 모드가 영상 창으로 열려요. 채린의 말과 표정은 보이지만, 말 걸기는 탭으로 돌아와서 해 주세요.」
  (⏯ 매핑이 확인되면 뒤에 「⏯ 버튼으로 음성을 켜고 끌 수 있어요.」)
- 설정의 PIP 영역(Safari): 「Safari는 보기 전용 미니 모드예요. 말 걸기까지 하려면 Chrome·Edge를 써 주세요.」
- PiP 안: 이름·EP·통화 시간, 친밀도 단계·막대, 최신 대사(3줄), 답장 오는 중 점 3개, 「말하는 중」 막대, 「음성 꺼짐」 배지.
  얼굴(눈·입)은 덮지 않는다(대사는 어깨 아래).
- ⏯ = 메이트 음성 켜기/끄기, ⏭ = 쓰다듬기(짧은 반응). 의미가 직관적이지 않으므로 안내 문구로 한 번만 알린다.

## 9. 위험

1. **Safari가 스트림 영상 PiP를 거절**하거나(4-1) 숨긴 탭에서 **프레임이 멈출** 수 있다(4-2) — 출시 여부를 가르는 위험.
2. **열려 있는 동안 메인 화면 모델도 PiP fps로 그려진다**(외부 구동). 탭이 보이는 상태에서는 60fps → 24fps로 덜 부드럽다.
3. 숨긴 탭에서 세션 동기화·카메라 판정 타이머는 여전히 느려진다. PiP가 열려 있으면 「보는 중」으로 치지만(`setVideoPipShowing`),
   카메라 자리 비움 판정 주기가 길어질 수 있다. Document PiP처럼 타이머를 PiP 창으로 옮길 방법이 없다.
4. 음성: PiP가 열려 있으면 숨긴 탭에서도 TTS를 계속 재생한다(Document PiP와 같은 규칙). Safari의 「지금 재생 중」이 TTS 오디오와
   PiP 영상 중 무엇을 잡는지에 따라 ⏯가 엉뚱한 쪽으로 갈 수 있다(4-3에서 확인).
5. 배터리: 숨긴 탭에서도 GPU 합성이 계속된다. 15fps 기본, 오래 열어 두는 공부 시간이 길면 체감될 수 있다.
6. 진단용 `pipLive=1`은 닫혀 있어도 모델을 외부 구동한다 — 출시 때 제거.

## 10. 직접 해 보는 방법 (mock)

```bash
VITE_DATA_SOURCE=mock npx vite --host 127.0.0.1 --port 5253 --strictPort
```

1. Safari에서 `http://127.0.0.1:5253/?safariPip=1` → 홈의 채린 카드 「연결」 → 통화 화면. 왼쪽 아래 진단 패널이 보이면 켜진 것.
2. 독의 「미니 모드(보기 전용)로 띄우기」(화면 묶음, 좁으면 「…」 안) → PiP 창.
3. 다른 탭(⌘T)으로 20초, 다른 앱을 전체 화면으로 20초 → PiP의 `#프레임 수`·표정·시간이 계속 움직이는지 보고, 돌아와서 패널의 「마지막 숨김」 줄을 읽는다.
4. PiP 위에 마우스를 올려 나오는 버튼을 눌러 보고 패널 로그를 본다.
5. 변형: `?safariPip=1&pipCapture=auto`, `&pipFps=15`, `&pipLive=1`(닫혀 있어도 미리보기가 움직임). 끄기: `?safariPip=0`.
   Chrome에서 같은 것을 보려면 `?safariPip=force`.

## 11. 바뀐 파일

| 파일 | 내용 |
|---|---|
| `src/features/mates/video-pip.ts` | 플래그 읽기(탭에 기억), 지원 판별, 캔버스→스트림→영상→PiP 컨트롤러, Worker 시계, Media Session, 진단 수치 |
| `src/features/mates/video-pip-scene.ts` | PiP 한 프레임 그리기(배경·모델·머리줄·친밀도·대사·말하는 중·음성 꺼짐), 줄바꿈·크롭 |
| `src/features/mates/use-video-pip.ts` | 통화 화면 훅(`useVideoPip`, `useVideoPipFeed`) |
| `src/features/mates/components/VideoPipDiagnostics.tsx` | 진단 패널(미리보기 영상 + 수치 + 로그) |
| `src/features/live2d/live2d-stage.ts`, `src/features/mate-render/AlivingRenderer.ts`, `AlivingSessionStage.ts`, `session-model.ts` | `setExternalFrames` / `stepFrame` (선택적, 기본 꺼짐) |
| `src/features/mates/document-pip.ts` | `setVideoPipShowing` — 열려 있으면 `isConnectionVisible()` true |
| `src/pages/ConnectionPage.tsx` | 플래그일 때만 독 버튼·음성 규칙·피드·진단 패널 연결 |
| `src/main.tsx` | 시작 시 `?safariPip=…`를 탭에 기억(dev·mock만) |
| `scripts/spike-video-pip-bench.mjs`, `scripts/check-video-pip.mjs`, `tests/video-pip.test.ts` | 벤치·실화면 확인·단위 테스트 |
