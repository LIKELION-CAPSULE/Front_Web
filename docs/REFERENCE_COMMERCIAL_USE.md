# 사용 중인 외부 코드·라이브러리의 상업 이용

확인일: **2026-12-01, 한국 시간**(폰트 3종과 Selfie Segmenter 추가, 나머지는 2026-11-05 확인 그대로). 현재 서비스에 포함된 외부 소스·라이브러리·폰트만 기록합니다.

| 사용 대상 | 공식 조건 | 현재 적용 |
| --- | --- | --- |
| AnimateIcons Lucide | [MIT](https://github.com/Avijit07x/animateicons/blob/main/LICENSE) 및 원본 Lucide ISC/Feather MIT, 권리 표시 보존 | 41종의 공식 SVG·모션을 로컬 적용했습니다. [고정 출처/해시](../src/shared/ui/animate-icons/upstream.json), [MIT](../public/licenses/AnimateIcons-MIT.txt), [Lucide/Feather 고지](../public/licenses/AnimateIcons-Lucide-NOTICES.md)를 배포합니다. |
| Tween UI Number Counter | [MIT](https://github.com/StaticMania/tween-ui/blob/main/LICENSE), 권리 표시 보존 | 공식 소스의 GSAP·NumberFlow 숫자 롤링을 리포트에 적용하고 [해시/변경 범위](../src/shared/ui/number-counter/upstream.json), [원문](../public/licenses/TweenUI-MIT.txt)을 보존합니다. |
| NumberFlow 0.6.2·Motion 14.9.1 | 설치 패키지 MIT, 권리 표시 보존 | 카운터·아이콘에 사용하며 [NumberFlow](../public/licenses/NumberFlow-MIT.txt)·[Motion](../public/licenses/Motion-MIT.txt)·[Framer](../public/licenses/FramerMotion-MIT.txt)·[esm-env](../public/licenses/esm-env-MIT.txt) 원문을 배포합니다. |
| Originkit Satin Ribbon | 상업 서비스 사용 가능. 컴포넌트를 모아 다른 서비스를 만들거나 판매하는 재배포 금지(2026-11-25 사용자 확인) | 내 기록 배경. 색·속도·해상도·상호작용을 서비스에 맞게 개조했습니다([satin-renderer.ts](../src/features/records/satin-backdrop/satin-renderer.ts), 파일 머리에 출처 주석). |
| UI Beats Scratch to Reveal | [MIT](https://github.com/nikhils4/ui-beats/blob/main/LICENSE.md). 상업 사용 가능, 저작권·허가문 보존 | 홈 배너의 지우기 컨트롤러를 원본 기반으로 수정했습니다. 소스 옆과 [배포 고지](../public/licenses/ui-beats-ScratchToReveal-LICENSE.md)에 원본 고지를 유지합니다. |
| GSAP 3.15.0 | [Standard No Charge](https://gsap.com/community/standard-license/). 상업 앱 사용 가능, 원본 권리 표시 보존. 경쟁 시각 애니메이션 빌더 등의 용도는 제한 | 로그인 포스터·리포트 숫자 애니메이션에서 사용합니다. `@gsap/react` 2.1.2의 [원문 고지](../public/licenses/GSAP-React-NOTICE.txt)도 배포합니다. 원본 코드 주석과 [배포 고지](../public/licenses/GSAP-NOTICE.txt)를 유지합니다. |
| Lucide / Feather 계열 SVG 윤곽 | [Lucide ISC 및 Feather 파생 MIT](https://github.com/lucide-icons/lucide/blob/main/LICENSE). 상업 사용 가능, 저작권·허가문 보존 | 로컬 아이콘의 해당 윤곽을 위한 [배포 고지](../public/licenses/lucide-feather-LICENSE.txt)를 유지합니다. |
| ReactDrops Showcase Pointer 0.1.0 (`showcase-pointer`) — **2026-11-30 제거** | [ReactDrops Component License 1.0](https://reactdrops.dev/license.txt) | 예전 홈 「사용법 보기」 코치마크의 채린 커서. 2026-11-30 사용자 결정으로 투어 안내가 캡슐 마스코트 말풍선으로 바뀌어 `src/shared/ui/showcase-pointer/`를 지웠다. 지금 배포본에는 들어가지 않는다(기록용). |
| Live2D 샘플 모델 5종(히요리 PRO·하루(안내)·치토세 PRO·엡실론 PRO·완코, 로컬 개발용) | [무상 제공 마테리얼 사용 허락 계약](https://www.live2d.com/ko/learn/sample/model-terms/), 라이선스 유형 「Live2D 오리지널 캐릭터」. 일반 사용자·소규모 사업자(직전 연 매출 1,000만 엔 미만)는 상업 이용 가능, 중·대규모 사업자는 비공개 테스트 용도만. **표기 의무**: 「본 작품의 캐릭터에는 주식회사 Live2D의 저작물이 이용되었습니다.」 취지의 문구를 사용자가 볼 수 있는 곳에 둔다. 개별 조건: 히요리는 디자인 변형 금지(색 변경·필터·마스크로 모양 변경 금지), 완코는 「떡」 설정 존중. 공통으로 모델 자체의 색 보정·변형 금지 | 사용자 아바타(가입 1단계, 계정 설정 프로필 탭)에서 고르기만 한다(색·모양 커스터마이즈 없음). 연출은 모델 뒤의 빛과 무대 하단(허리)의 페이드만 쓴다. 표기 문구 「본 서비스의 아바타 캐릭터에는 주식회사 Live2D의 저작물이 이용되었습니다.」를 아바타 선택 UI 아래에 둔다(`LIVE2D_CREDIT`, [AvatarDial.tsx](../src/features/profile/components/AvatarDial.tsx)). **모델 파일은 저장소에 없다**(공개 저장소). 모델을 불러오는 동안 보이는 포스터(모델 시작 프레임을 앱 무대에서 렌더한 출력 그림, 모델 데이터 아님)는 저장소의 `src/assets/avatars/posters/`에 있다(2026-12-01, 운영 아바타 모델인 하루 일반 버전·히요리 2종). 운영 아바타는 2종(기본 아바타 = 하루 일반 버전, 히요리)이고 위 5종은 로컬 개발용 샘플이다. **나토리(Jin Natori)는 Live2D 「콜라보레이션 캐릭터」(상업 이용·변형·배포 불가)라 사용할 수 없어 2026-12-01 운영·로컬 아바타에서 제거했다.** 로컬은 `local-assets/avatars/`(Git 제외), 운영은 서버가 `GET /api/avatars`로 제공한다(2026-11-25). |
| React·React DOM·React Router·scheduler·Tailwind CSS·tailwind-merge | 설치 패키지의 MIT | 해당 라이브러리를 실제 사용하며 원문 고지를 배포 폴더에 포함합니다. |
| Pretendard·Hahmlet | SIL OFL 1.1 | 공식 원본 폰트를 자체 호스팅하고 원문 고지를 배포 폴더에 포함합니다. Hahmlet은 [공식 Google Fonts 배포본](https://github.com/google/fonts/tree/main/ofl/hahmlet)을 글리프·글자 범위 변경 없이 WOFF2로 압축만 해 사용하며 [OFL 고지](../public/licenses/Hahmlet-OFL.txt)를 포함합니다. JetBrains Mono는 현재 앱에서 사용하지 않으며 과거 고지만 보존합니다. |
| Galmuri 2.40.3 (Galmuri11 Bold) | SIL OFL 1.1, Copyright (c) 2019–2025 Lee Minseo. 상업 이용 가능, **Reserved Font Name 없음**이라 서브셋·재압축 가능. 폰트 자체를 단독 판매하지 않고 저작권·라이선스 고지를 보존 | 작은 게임 UI 라벨(대사창 이름표·「N일차」·「EP.0N」·친밀도 상승 라벨)에만 씁니다. 원본 TTF를 글자 범위별 woff2 3조각으로 나눠 자체 호스팅하고, [OFL 고지](../public/licenses/Galmuri-OFL.txt)를 배포합니다. 출처·해시·슬라이스: [폰트 배포 기록](../src/assets/fonts/README.md). |
| Nanum Pen Script·Nanum Brush Script (Google Fonts 배포본) | SIL OFL 1.1, Copyright (c) 2010 NHN Corporation(Sandoll Communications 디자인). 상업 이용 가능. **Reserved Font Name(Nanum, NanumPen, NanumBrush 등)이 있어 수정본에 그 이름을 쓸 수 없음** | 메이트가 남기는 말(연결 기록 마무리 한마디·내 기록 한마디·기록 카드 한마디)에만 씁니다(채린 펜, 서도현 붓). 서브셋·재인코딩을 하지 않고 **Google Fonts가 배포하는 woff2 조각을 바이트 변경 없이** 자체 호스팅합니다(CSS의 `size-adjust`·메트릭 보정만 추가). [Nanum Pen Script](../public/licenses/NanumPenScript-OFL.txt)·[Nanum Brush Script](../public/licenses/NanumBrushScript-OFL.txt) 고지를 배포합니다. 조각별 출처·해시: [폰트 배포 기록](../src/assets/fonts/README.md). |

GSAP는 외부 라이브러리가 맞습니다. 라이브러리 사용에도 그 라이선스가 적용되므로 원본의 저작권·라이선스 표시는 보존합니다. 공식 약관에는 별도의 서비스 화면에 사용 문구나 로고를 추가하라는 요구가 없습니다. 프로젝트의 고지 문서와 `public/licenses` 파일은 배포물의 출처·이용 조건을 관리하기 위해 유지합니다.

실제 배포 고지 목록은 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), 원문 파일은 [public/licenses](../public/licenses)에 있습니다.

## 브라우저 얼굴 감지

| 사용 대상 | 공식 조건 | 현재 적용 |
| --- | --- | --- |
| MediaPipe Tasks Vision 1.2.0 및 Face Landmarker float16 v1 | Apache-2.0. 상업 이용 가능, 원문 라이선스·권리 표시 유지 | 공식 `.task`와 패키지 JS/WASM을 자체 호스팅합니다. 구성 모델 3개의 공식 모델 카드·원본 URL·해시는 [모델 문서](../public/models/README.md)에 기록합니다. |
| MediaPipe Selfie Segmenter float16 v1 (`selfie_segmenter.tflite`, 249 KB) | Apache-2.0(같은 [MediaPipe 라이선스](../public/licenses/vision/MediaPipe-LICENSE.txt)). 상업 이용 가능, 원문 라이선스·권리 표시 유지 | 통화 화면 「나」 타일의 가상 배경(흐림·그림)에만 씁니다. 공식 모델을 **변경 없이 자체 호스팅**하고(앱과 같은 출처에서 제공), 브라우저 안에서만 돌며 마스크는 밖으로 나가지 않습니다. 원본 URL·SHA-256 고정은 [모델 목록](../public/models/manifest.json)·[모델 문서](../public/models/README.md)에 있습니다. |

MVP는 MediaPipe만 사용합니다. YOLO 기반 휴대폰 감지는 MVP 이후로 미뤘으며, 관련 가중치·런타임·의존성과 사용 고지를 배포물에서 제거했습니다. 사용 중인 MediaPipe의 Apache-2.0 원문 고지는 유지합니다.
