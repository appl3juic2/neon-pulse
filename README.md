# NEON PULSE — 10초를 버텨라

손가락 하나로 코어를 끌어, 사방에서 날아오는 네온 파편을 피하는 **1분 컷 반응속도 아케이드**.
설치 없이 브라우저에서 바로 실행됩니다. (모바일 세로 · PC 와이드 대응)

**▶ 플레이: https://appl3juic2.github.io/neon-pulse/**

## 게임 규칙

- 코어를 끌어 장애물을 피합니다. **1회 피격 = 종료**
- ◆ 코인을 먹으면 점수와 콤보가 올라갑니다
- 시간이 지날수록 스폰·속도가 빨라지고, 25초부터는 **예고선이 뜨는 막대 장애물**이 추가됩니다
- 10 · 20 · 30 · 45 · 60 · 90 · 120초마다 섹터가 올라갑니다
- 결과는 **F ~ SSS+** 등급으로 판정되고, 최고 기록은 브라우저(`localStorage`)에 저장됩니다

## 조작

| 환경 | 조작 |
| --- | --- |
| 모바일 | 화면을 끌어 코어 이동 (손가락이 코어를 가리지 않게 자동 오프셋) |
| PC | 마우스 이동 / 드래그, `WASD` · 방향키 |
| 공통 | `Space`·`Enter` 시작·재시작, `R` 재시작, `M` 음소거 |

## 기술

- Vanilla JS + Canvas 2D (의존성 0개), `requestAnimationFrame` 기반 60fps
- Web Audio API로 효과음 합성 (외부 음원 파일 없음), 음소거 설정 저장
- 반응형: DPR 대응, 세로/가로 모두 전체 화면, `safe-area` 대응
- 부드러운 그레이즈(아슬아슬 회피) 판정, 스윕 충돌 검사로 고속 터널링 방지
- SEO·공유: OG/Twitter 카드 메타, 기록 공유 버튼(Web Share API + 클립보드 폴백)

## 수익화

`assets/game.js` 상단 `MONETIZATION` 객체 한 곳에서 관리합니다.

- **쿠팡 파트너스**: 결과 화면 하단 추천 카드 1장 (`AF7326873`) + 공정위 문구
- **Google AdSense / Kakao AdFit**: 심사 통과 후 `enabled: true`와 ID를 넣으면 `#ad-slot-infeed`에 노출
- 플레이 화면은 광고 없이 깔끔하게 유지됩니다

## 로컬 실행

```bash
python3 -m http.server 8000
# http://localhost:8000
```

## 라이선스

코드는 자유롭게 참고하세요. 폰트는 Pretendard(SIL OFL), IBM Plex Mono, Syncopate(각 라이선스) 를 CDN으로 불러옵니다.
