# 미니 모드(보기 전용) — Safari (2026-12-01)

> Safari(macOS)에는 Document Picture-in-Picture가 없어 「미니 모드」를 못 썼다(국내 데스크톱 약 6%).
> 통화 장면을 캔버스에 그려 **일반 영상 PiP 창**으로 띄우는 「미니 모드(보기 전용)」를 Safari에만 켠다.
> 스파이크: draft PR #281 (`spike/safari-video-pip`, 참고용으로 그대로 둠). 기능: `feat/safari-mini-mode`.

## 1. 실제 Safari 확인 결과 (사용자, 2026-12-01)

| 항목 | 결과 |
|---|---|
| 캔버스 스트림 영상이 PiP로 열리는가 | **열림** (스파이크) |
| 다른 앱이 앞에 있어도 계속 움직이는가 | **움직임** (프레임 #2112, 약 22fps, Worker 시계) |
| PiP 창 버튼 | ⏯ (메이트 음성 켜기·끄기 동작), **±10초 이동(⟲10 · ⟳10)**. ⏭은 안 보임 |
| ±10초 버튼 (실시간 스트림 `srcObject`) | **아무 반응 없음** — Safari가 라이브 스트림에서는 버튼을 페이지에 넘기지 않음(자동 확인: currentTime을 바꿔도 `seeking` 이벤트조차 없음) |
| ±10초 버튼 (**MediaRecorder → MSE 유한 영상**, 진단 변형 d) | **동작** — 다만 영상이 실제로 10초 전 장면으로 돌아감 → 지금 코드는 판정 즉시 라이브 끝으로 되돌림 |
| 메이트 음성 | mock은 신호음(정상). **실제 TTS는 머지 뒤 실서버에서 확인 필요** |

→ 결정: Safari 기본 경로 = **MSE 유한 영상**(d). 진단 변형 a·b·c는 지웠다.

## 2. 무엇을 하나

```
메이트 WebGL 캔버스 ─stepFrame(now)─▶ 2D 캔버스(320×400 CSS ×2 = 640×800, 24fps) ─captureStream─▶ MediaRecorder(H.264 MP4, 약 1초 조각, 2Mbps)
     (같은 태스크에서 drawImage)        + 이름·EP·시간·친밀도·대사/말하기·말하는 중·음성 꺼짐                     └─▶ MediaSource(SourceBuffer, sequence, duration 86400초)
                                         + 맨 아래 「⟲10 말하기 · ⏯ 음성 · ⟳10 쓰다듬기」                                   └─▶ <video muted playsinline> ─▶ requestPictureInPicture()
프레임 시계: Worker 타이머 (숨긴 탭의 rAF 정지·타이머 지연을 피함)
MSE를 못 쓰면(MediaRecorder·MediaSource 없음, 둘 다 받는 형식 없음, 녹화·붙이기 오류, 4초 안에 첫 조각 없음): 실시간 스트림(srcObject)으로 내려가고
⟲10·⟳10 매핑과 안내 줄의 해당 항목을 숨긴다(⏯ 음성만).
```

- **켜지는 곳**: `documentPictureInPicture`가 없고, 캔버스 스트림·영상 PiP가 있고, WebKit(`webkitSetPresentationMode`)이며
  마우스·트랙패드 환경(`(hover: hover) and (pointer: fine)`)일 때 = 데스크톱 Safari. Chrome·Edge·Firefox 151+는 Document PiP
  그대로. Android Chrome·아이폰 Safari는 제외. 판별: `video-pip.ts` `videoPipChosen`, 화면 공통: `mini-mode.ts` `miniModeKind()`.
- **부드러움·지연** (`video-pip-mse.ts`, §5-2): WebKit 녹화기는 조각 길이 설정과 상관없이 **약 1초마다** 조각을 낸다. 그래서
  재생 위치를 최신 프레임보다 **1.2초 뒤**에 두고, seek 대신 재생 속도(0.94~1.08)로 맞춘다. 더 가까이 두면 조각 사이에서 영상이
  바닥나 끊긴다(사용자가 본 끊김의 원인). 화면은 탭보다 약 1.2~2초 늦다.
  - 최신 끝에서 12초보다 오래된 부분은 `SourceBuffer.remove`로 지운다(버퍼는 12~14초로 유지) → 오래 켜 둬도 버퍼가 늘지 않는다.
- **언제 만들고 언제 버리나**:
  - 포인터나 포커스가 **독 근처에 오면** 준비(녹화 시작, 2fps·정지 이미지). 첫 조각이 붙어야 PiP를 열 수 있다(WebKit 약 0.3~1초).
  - 버튼을 누르면 **클릭 안에서 바로** PiP 요청. 준비 전이면 첫 프레임이 오자마자 요청하고, Safari가 거절하면
    「미니 모드를 열지 못했어요. 한 번 더 눌러 주세요」.
  - 열린 동안: 15fps, 모델은 외부 구동, 연결은 「보는 중」(음성 유지·PiP 시간 집계).
  - **닫히면 전부 해제**: Worker 시계, **MediaRecorder(정지·핸들러 제거), MediaSource(endOfStream), 객체 URL(revoke)**, 캔버스
    스트림 트랙, `<video>`(src 제거·load·페이지에서 제거), Media Session 핸들러, 모델 외부 구동. 통화가 끝나거나 화면을 떠나도 같음.
    준비만 하고 안 연 것은 독을 떠난 지 15초 뒤 해제.
  - 원본 `<video>`는 통화 무대 안, 방 그림 **뒤**(160×200). 사용자 Safari에서 이 상태로 열림 확인.

## 3. PiP 창 버튼

| Safari 버튼 | 들어오는 길 | 여기서 하는 일 |
|---|---|---|
| ⏯ | Media Session `play`/`pause` (영상을 직접 멈추면 그것도 같은 버튼) | 메이트 음성 켜기 / 끄기 (그림의 「음성 꺼짐」 배지) |
| ⟲10 | MSE 영상이 약 10초 **뒤로** 이동(`seeking`), 또는 Media Session `seekbackward` | **말하기**: 한 번 = 듣기 시작, 한 번 더 = 멈추고 보내기 |
| ⟳10 | 약 10초 **앞으로** 이동, 또는 `seekforward` | 쓰다듬기 (탭과 같은 짧은 반응) |

- 판정: 이동 폭이 5~15초면 ±10 버튼(`seekButton`), 그 밖(재생 막대를 끈 경우 등)은 버튼 아님. **어느 쪽이든 같은 이벤트 안에서
  곧바로 라이브 위치(버퍼 끝 − 1.2초, 평소 재생 위치)로 되돌린다** — 화면이 과거로 가지 않게. 이 되돌림은 자기 이동 표시(0.4초)로 다시 버튼으로
  읽히지 않고, `seeked` 때 또 떨어져 있으면 한 번 더 되돌린다(Safari가 자기 이동을 늦게 끝내는 경우). 멈춰 있으면 `play()`(await 안 함).
- 진단(`?safariPip=debug`)에 「되돌리기 뒤 첫 프레임: 프레임 간격 Nms (되돌리기부터 Nms)」가 남는다 — 화면이 멈춰 보인 시간.
- **재생 막대(타임라인)**: Safari PiP 창의 컨트롤은 페이지가 숨길 수 없다(AVKit이 그림). 막대가 보이더라도 끌면 아무 동작 없이
  최신 화면으로 돌아온다(위 판정). 사용자 확인에서 막대가 실제로 보이면 열려 있는 동안의 안내 문구에 「재생 막대는 쓰지 않아요」를
  붙인다(**재확인 2번**).
- 음성 인식이 없는 브라우저면 ⟲10에 아무것도 걸지 않고 안내 줄에서 「말하기」를 뺀다.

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

- `?safariPip=debug` — 진단 패널(미리보기, 소스 `mse`/`stream`, 그린·숨김 프레임, 버퍼·지연, 최근 16줄)과 그림 안 `live · mse · #N`.
  준비 중에도 실모델을 15fps로 그림. 로그 전부는 Web Inspector 콘솔 `[미니 모드]`: video 이벤트(seeking·seeked·ratechange·pause·
  play·playing·waiting·durationchange…와 currentTime/duration/rate), Media Session 호출, MSE 시작·실패·첫 조각, 되돌리기 프레임 간격.
- `?safariPip=force` — Chrome 등에서도 이 모드(시험용, `force,debug` 가능). Chrome은 MediaRecorder 첫 조각이 7초쯤 걸려 4초 뒤
  실시간 스트림으로 내려간다(대체 경로 확인용으로 쓸 수 있음).
- `?safariPip=0` — 끄기.

### 5-2. 부드러움 (2026-12-01, 실제 Safari에서 MSE 화면이 끊김 → 원인과 조정)

원인(Playwright WebKit 26.6 자동 측정, `?safariPip=debug` 패널 숫자 30초 평균):

| 조합 (주소 쿼리) | 그리기 | 표시 | 디코드 | 누락 | 조각 간격 | 지연 | 끊김(waiting) |
|---|---|---|---|---|---|---|---|
| 이전 확정판에 가까움 `pipSlice=100&pipLatency=0.12` (15fps) | 14.2 | 14.3 | 14.2 | 0 | **1039ms** | 0.7s | **31회** |
| 직전 기본 `pipSlice=200&pipLatency=0.5` (15fps) | 14.1 | 13.8 | 14.1 | 0 | 1034ms | 0.7s | **15회** |
| `pipRequest=1&pipSlice=200&pipLatency=0.5` (requestData도 호출) | 14.2 | 14.2 | 15.2 | 0 | 1026ms | 0.6s | 18회 |
| `pipSlice=250&pipLatency=0.8` | 14.3 | 13.7 | 14.6 | 0 | 1016ms | 0.6s | 0회 |
| **지금 기본** (24fps, 조각 1000ms, 지연 1.2s, 2Mbps) | 22.1 | 22.6 | 22.5 | 0 | 1005ms | 1.3s | **0회** (2번 측정 모두) |
| `pipSource=stream` (실시간 스트림, 24fps) | 22.1 | 22.1 | 22.3 | 0 | — | — | — |

- **조각은 설정과 상관없이 약 1초마다** 온다(100/200/250/1000ms, `requestData()`를 같이 불러도 1004~1039ms). 재생 위치를 최신
  프레임보다 1초 안쪽에 두면 다음 조각이 오기 전에 영상이 바닥나 멈췄다가 이어진다 = 사용자가 본 끊김. 지연 목표를 조각 간격보다
  길게(1.2초) 두니 끊김 0회. 대가: PiP 화면이 탭보다 약 1.2~2초 늦다(입 모양이 페이지에서 나오는 음성보다 늦게 보임).
- 15fps 자체도 실시간 스트림의 22fps보다 덜 부드럽다 → 기본 24fps(실시간·MSE 같이).
- **하이브리드(화면은 실시간 스트림, ±10은 MSE)는 불가능**: PiP 창은 영상 요소 하나를 보여 주고, 창의 ±10 버튼은 그 영상 요소에만
  작용한다. 실시간 스트림 영상을 PiP에 띄우면 그 버튼은 아무것도 못 하고(실제 Safari 확인), 따로 만든 MSE 영상은 PiP 창에 없으니
  버튼을 받을 수 없다.
- 개발용 조정 쿼리(`?safariPip=debug&…`, 탭에 기억): `pipFps` 15|24|30, `pipSlice` ms, `pipBitrate` bit/s, `pipType` `mp4`(H.264
  Baseline)·`main`(H.264 Main)·`webm`·전체 MIME, `pipLatency` 초, `pipRequest=1`(requestData), `pipSource=stream`(비교용).
- 진단 패널(1초마다): `그리기 a/b fps · 표시 c fps`, `디코드 d fps · 누락 e fps`, 사용 중 MIME, `조각 n개 · 평균 KB · 간격 ms`,
  `버퍼 s · 지연 s · 속도 · 끊김 n · 점프 n`.

| 방식 | 부드러움 | ±10 (말하기·쓰다듬기) | 지연 | 비용 |
|---|---|---|---|---|
| 실시간 스트림 (`pipSource=stream`) | 좋음 (사용자 확인 22fps) | **안 됨** — ⏯ 음성만 | 거의 없음 | 낮음 |
| MSE 유한 영상 (지금 기본) | 자동 측정상 같은 수준(끊김 0) — **실제 Safari 재확인 필요** | 됨 | 약 1.2~2초 | 인코딩 더해짐 |

### 5-1. 장시간 측정 (2026-12-01, Playwright WebKit 26.6 헤드리스, 진단 모드로 MSE를 15fps 계속 돌림, 10분)

| 시점 | 소스 | 버퍼 | 지연(표본) | WebKit 프로세스 RSS 합 | CPU(코어 1개 대비) |
|---|---|---|---|---|---|
| 통화 화면만 (기준) | — | — | — | 1015MB | 60.5% |
| 0.5분 | mse | 11.9s | 0s | 1156MB | 63.8% |
| 3분 | mse | 12.9s | 0s | 994MB | 60.3% |
| 6분 | mse | 13.0s | 1.01s | 1451MB | 58.3% |
| 6.5분 | mse | 13.0s | 0s | 1682MB | 58.6% |
| 7분 | mse | 13.0s | 0s | 1072MB | 59.1% |
| 9.5분 | mse | 13.0s | 0s | 1073MB | 58.1% |

- **버퍼**: 12~14초에서 고정(`SourceBuffer.remove(0, 끝−12초)`). 1.5Mbps면 약 2.3~2.6MB → **1시간이어도 같은 크기**. 첫 측정에서 앞쪽 틈
  때문에 지워지지 않는 조각이 남아 버퍼가 35초까지 늘던 것을 고침(0초부터 지움).
- **메모리**: 984~1682MB 사이를 오르내리는 GC 톱니. 10분 동안 증가 추세 없음(마지막 1073MB, 기준 1015MB) → 1시간 추정도 같은 범위.
- **CPU**: 헤드리스 WebKit은 모델을 소프트웨어로 그려서 통화 화면만으로 60%라 MSE 몫(인코딩·붙이기)은 측정 잡음(±3%p) 안에 묻힘.
  실제 Safari는 하드웨어 H.264 인코더를 쓰므로 스파이크의 실시간 스트림 측정(15fps에서 코어의 몇 %)에 조금 더하는 수준으로 추정.
  **실제 값은 활동 상태 보기로 확인 필요.**
- **지연**: 표본의 대부분 0초, 가끔 약 1초(버퍼 틈에서 잠깐 멈춘 순간) → 250ms 안에 라이브 끝으로 되돌림.
- 헤드리스 WebKit은 화면 합성이 없어 MSE 영상의 「표시 프레임」이 초당 약 4장으로 잡힌다(그린 프레임은 13.5장). 입력을 고정 fps
  (`captureStream(15)`)로 바꿔도 같아 측정 환경 탓으로 봄 — **실제 Safari에서 부드러운지 확인(재확인 2번)**.
- 10분이 지나면 mock이 「10분 무입력 자동 종료」로 통화를 끝냈고, 그때 미니 모드 자원도 함께 해제된다.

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

## 7. 실제 Safari 최종 확인 (사용자)

mock 서버: `VITE_DATA_SOURCE=mock npx vite --host 127.0.0.1 --port 5253 --strictPort` (Orca 터미널에 떠 있음)
실제 모습: `http://127.0.0.1:5253/?safariPip=0` → 채린 「연결」 → 독 「미니 모드(보기 전용)로 띄우기」

1. **⟲10 / ⟳10**: 누르면 말하기(그림에 「듣는 중」, 한 번 더 누르면 보냄) / 쓰다듬기(채린 반응)가 되고, **화면이 10초 전으로 가지
   않는가**(잠깐 멈칫하는 정도는 진단 `?safariPip=debug`의 「프레임 간격」으로 잼).
2. **부드러움·지연·재생 막대**: PiP의 채린이 끊기지 않고 움직이는가, 탭과 나란히 볼 때 늦음이 거슬리지 않는가, PiP에 재생 막대·시간 표시가 보이는가.
3. **닫기·종료 해제**: PiP를 닫거나 통화를 끝낸 뒤 활동 상태 보기에서 Safari CPU가 내려가는가(`?safariPip=debug`면 패널이
   「스트림 없음」).

## 8. 남은 위험

1. 화면이 약 0.2~0.5초 늦다(녹화·붙이기). 대사·말하는 중 표시도 같은 만큼 늦다.
2. H.264 인코딩이 더해져 CPU가 실시간 스트림보다 조금 더 든다(위 측정). 하드웨어 인코더를 쓰는 실제 Safari는 더 낮을 수 있다.
3. 열려 있는 동안 메인 화면 모델도 15fps로 그려진다(외부 구동).
4. 숨긴 탭에서 세션 동기화·카메라 판정 타이머는 느려진다. PiP 시간은 집계된다.
5. 서버 에피소드 배경이 CORS 없이 다른 도메인에서 오면 배경을 빼고 그린다 — 운영 이미지 호스트 CORS 확인 필요.
6. 실제 TTS 음성·⏯와 Safari 「지금 재생 중」의 관계는 실서버에서 확인.
7. 통화가 24시간(86400초)을 넘으면 영상 길이 끝에 닿는다 — 현실적으로 없음.

## 9. 파일

| 파일 | 내용 |
|---|---|
| `src/features/mates/video-pip.ts` | 판별, 문구, 버튼 매핑(`videoPipActions`·`seekButton`), 캔버스→(MSE|스트림)→영상→PiP 컨트롤러와 해제, 개발 스위치 |
| `src/features/mates/video-pip-mse.ts` | MediaRecorder → MediaSource 유한 영상, 재생 속도로 지연 유지·버퍼 정리·실패 보고·해제, 진단 수치 |
| `src/features/mates/video-pip-scene.ts` | PiP 한 프레임(장면·말하기 상자·버튼 안내 줄) |
| `src/features/mates/use-video-pip.ts` | 통화 화면 훅: 독 근처 준비·닫히면 해제·알림·피드 |
| `src/features/mates/mini-mode.ts` | `miniModeKind()` — 설정·투어가 쓰는 공통 판별 |
| `src/features/mates/components/VideoPipDiagnostics.tsx` | `?safariPip=debug` 진단 패널 |
| `src/features/live2d/*`, `src/features/mate-render/*` | `setExternalFrames` / `stepFrame` (기본 꺼짐) |
| `src/features/mates/document-pip.ts` | 「지원 안 함」 문구, `miniWindowOpen()`(서버 PiP 시간), 열려 있으면 「보는 중」 |
| `src/features/mates/use-push-to-talk.ts` | `videopip` 누름: 탭이 숨겨져도·창이 흐려져도 끊지 않음 |
| `src/pages/ConnectionPage.tsx`, 설정 패널, 투어 | 버튼·알림·문구 |
| `scripts/check-video-pip.mjs`, `scripts/spike-video-pip-bench.mjs`, `tests/video-pip.test.ts`, `tests/service-tour.test.ts` | 확인·벤치·테스트 |
