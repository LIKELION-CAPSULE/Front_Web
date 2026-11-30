# 서비스 투어 마스코트 포즈

「사용법 보기」 서비스 투어(`src/features/tour/`)의 안내 마스코트 포즈. 친구 초대 화면의 보라 후드 마스코트(`src/assets/invite/invite-mascot-left.webp`·`invite-mascot-right.webp`)와 같은 캐릭터다. 파일 이름이 포즈 이름이고(`tour-steps.ts`의 `pose`), `tour-mascot.ts`가 이 폴더를 읽어 연결한다. 없는 포즈는 초대 화면의 두 장(`wink` 주먹·`cheer` 만세)으로 대신한다.

| 파일 | 크기 | 포즈 | 바라보는 쪽 |
|---|---|---|---|
| `pointing.webp` | 400×504 | 오른쪽 위를 가리키기 | 오른쪽 |
| `explaining.webp` | 400×504 | 손바닥을 펴고 설명하기 | 오른쪽 |
| `waving.webp` | 400×504 | 손 흔들기 | 오른쪽 |

새 포즈는 같은 크기의 투명 WebP로 오른쪽을 보게 그려 넣는다(왼쪽을 보면 `tour-mascot.ts`의 `FACING`을 고친다). 투어는 마스코트가 말풍선 쪽을 보도록 필요하면 좌우를 뒤집는다.

출처: Codex imagegen(2026-11-30), 초대 화면 마스코트 원본 2장을 참조로 생성. 투명 배경 400×504로 정리.
