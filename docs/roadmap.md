# 새우맵 로드맵

규칙: 순서는 바꿔도 되지만 완료 조건은 낮추지 않는다. 항목이 끝나면 [x]. 새 세션은 이 파일에서 다음 미완료 항목을 집는다.
상세 계획은 각 Phase 시작 시 플랜 모드로 docs/plans/phaseN-*.md 에 작성. **화면이 있는 Phase는 먼저 docs/design.md의 해당 화면 블록을 v2 디자인 언어로 다시 쓴 뒤(v1 초안 그대로 구현 금지) 플랜 → 구현.**

## Phase 0 — 스캐폴드 · 하네스
- [x] Next.js(App Router, TS) + Tailwind + Pretendard self-host + coolicons(Iconify ci)
- [x] 프리셋: @tsconfig/strictest, typescript-eslint strict-type-checked, eslint-plugin-jsx-a11y, eslint-plugin-boundaries, t3-env, react-hook-form+zod, cva, PR 템플릿
- [x] CLAUDE.md + docs/ 배치 (spec, design, roadmap, decisions, plans/)
- [x] lib/mock/ 에 places·checkins·reviews JSON + lib/data.ts 읽기 함수
- [x] 훅: 편집 후 lint / Stop 시 typecheck·lint·test / 시크릿 쓰기 차단 + gitleaks
- [x] ci.yml (typecheck→lint→test→gitleaks→build→스모크)
- [x] .claude/agents/reviewer.md (+ gap-sweeper.md 스펙 대조 감사)
- [x] Codex PR 리뷰 연결: GitHub 앱 설치 + repo에서 Code review·Automatic reviews 켜기 + AGENTS.md 배치 (동작 검증은 Phase 1 첫 PR에서)
- [x] 네이버 지도(NCP Maps, Client ID) + 목 핀 렌더 → ~~Vercel~~ **Cloudflare Workers 배포** (decisions.md 2026-09-01) + 콘솔 사용량 알림 설정
- 완료: ✅ 2026-09-01 — 폰에서 https://saeu-map.saeu-map.workers.dev 핀 50개 확인, CI 초록, 로컬 3종 통과

## Phase 1 — 지도 메인 (spec 4.1 · design 화면 1)
- [x] 자동 배포 배선: GH Actions main→deploy / PR→프리뷰 업로드 (decisions.md 2026-09-01, 시크릿 등록 선행) — 배선 완료·PR에서 발화 확인은 시크릿 등록 후 (아래 결과 참조)
- [x] 마커: 카테고리 색점(2026-09-07 새우 플레이스홀더로 교체 — 카테고리는 링이 말한다), 클러스터링, 신규 점선, 6개월 무활동 투명도
- [x] 바텀시트 + 카드 리스트 (카드 구성 spec 4.1 마지막 줄)
- [x] 탭 전체/구이/회 · 칩 새로 들어온 집/찜한 곳 · 정렬 3종 · 검색(우리 데이터)
- [x] 시즌 카운터 · 이벤트 카드 슬롯(설정값, 닫기)
- 완료: design 화면 1의 1~9 전부 존재, 320/390/430 확인, 스모크 통과, 갭 스윕 미구현 0건
- 결과: ✅ 2026-09-01 — 갭 스윕 78항목 중 미구현 0(부분 1건은 같은 날 수정), 320/390/430 스크린샷, 테스트 98개, CI 스모크(workerd 기동) 추가. PR→프리뷰 잡 발화 확인(PR #2 코멘트), main→deploy는 머지 시 첫 발화 (docs/plans/phase1-map.md 결과 참조)
- [x] 리디자인 ✅ 2026-09-02 — 버틸까 디자인 언어·토큰 v2(Primitive+Semantic, 임의값 0), 지도 위 두 층, 드롭다운 카테고리·사이드 칩 5개, 시트 헤더 정렬 트리거·라이브 캡션, 썸네일 카드, 썸네일/레드 클러스터 마커, FAB. 테스트 117개 (docs/plans/phase1-redesign.md, decisions.md 2026-09-02)

## Phase 2 — 상세 (spec 4.2 · design 화면 2)
- [x] 화면 2의 1~10 순서 그대로 (요약/전체 확장 인터랙션 포함)
- [x] "다녀왔어요" 낙관적 업데이트 + 실패 롤백 (목: delay 400ms, 10% 실패)
- [x] 수정 입구 6곳 + 신규 배너 변형 + 4상태
- [x] 얕은 /place/[id] 라우트 + 공유 딥링크 (SSR 메타·OG는 Phase 5 그대로 — decisions.md 2026-09-02)
- [x] security-reviewer 에이전트 추가 (첫 쓰기 동작 도입 시점)
- 완료: design 화면 2(v2) 항목 전수 대조 + 버틸까 Figma 문법 비교로 차이 0(목업 기준 정정 2026-09-02), 다녀왔어요이 +1/롤백 동작, 갭 스윕 0건
- 결과: ✅ 2026-09-03 — 갭 스윕 78항목 중 미구현 0(부분 5건: 3건 같은 날 수정, 2건은 목 데이터로 화면 재현 불가라 단위 테스트로 확인), 320/390/430 스크린샷 20장, 테스트 166개, workerd에서 `/place/[id]` 200·없는 id는 not-found+noindex(상태 코드는 200, 진짜 404는 Phase 5), security-reviewer 발화 확인(낮음 4 반영). 상세는 docs/plans/phase2-detail.md 결과.
- 후속(완료 선언 뒤, 같은 날 `feat/phase2-redesign`): 화면 2 리디자인(확인 줄 해체·정보 블록화·사진 스트립·뷰어·신고) → 빈 사진 상태 최종안 → 정보 블록에 최근접역 + 호선 배지(OSM 파생) → 정보 블록 미세 조정(아이콘 열·16px 배지·접히는 주소·지번 축약). 테스트 166 → 208개. 결정은 decisions.md 2026-09-03 6항목, 플랜은 phase2-detail-redesign·phase2-photo-viewer·phase2-nearest-station.md.

## Phase 3 — 제보 플로우 (spec 4.3 · design 화면 3)
- [x] 4단계 + 완료 화면, 진행바
- [x] 1단계 가게명 검색 → 기존 가게 전환 갈림길
- [x] 2단계 지도 핀 + 주소 검색 + 150m·유사도 중복 재검사(same_place 이식)
- [x] zod 검증, 제출 시 즉시 노출(목: places에 추가 + isNew)
- 완료: 중복 가게 제보 시 기존 상세로 전환됨, 신규 제보가 지도에 바로 뜸, 갭 스윕 0건
- 결과: ✅ 2026-09-04 — PR #6 머지(4단계 퍼널 + 보완 4건: 탭 핀 이동·30m 근접·전국 허용·몇 마리 입력), Codex 코멘트 5건 사람 선별 반영(decisions.md 2026-09-04). 플랜(phase3-report·-followup)에 갭 스윕 결과가 기록되지 않아 수치는 미상 — Phase 4 갭 스윕이 화면 3의 입구(제보 FAB·완료 화면 리뷰 유도)까지 함께 훑어 미구현 0을 확인했다(2026-09-05).
- 후속: 프리뷰 실기기 확인에서 뷰포트 문제 3건(`fix/device-viewport`, decisions 2026-09-04) — DevTools 390×844가 거짓(실기기 656~702px), `viewport-fit: cover` 누락으로 safe-area 토큰 4개 무효, 지도 중심이 보이는 띠보다 85~105px 아래. 검색 바를 떠 있는 pill로 바꿔 보이는 지도 353 → 421px.

## Phase 4 — 신규 패널 · 내 활동 · 로그인 분기 (spec 4.4 · design 화면 4·5)
- [x] ~~신규 패널: 리스트 + 맞아요/달라요 + 검증 전/확인됨 + 빈 상태~~ → **관리자로 이동**(2026-09-05, spec 4.4 재작성). 만들어 눌러 본 뒤 참여가 안 나온다고 판단 — 사유 시트만 상세 [정보 수정 제안]으로 살렸다
- [x] 찜(하트 토글 + 칩 필터 + 목 유지), 내 활동 탭 3개, 로그아웃·탈퇴 자리
- [x] 로그인 분기 목 토글 (익명/카카오), 리뷰 진입 시 로그인 시트
- [x] 리뷰 작성 폼 (별점 필수·후기 선택), 3개 미만 평균 숨김, 본인 수정·삭제
- 완료: 익명↔로그인 토글로 모든 분기 확인 가능, 갭 스윕 0건
- 결과: ✅ 2026-09-05 — 갭 스윕 미구현 0(부분 4건·모호 4건은 같은 날 수정·확정), Playwright 390×702·390×656·320×480 + workerd(:8787) 한 바퀴, security-reviewer 중간 1·낮음 4 반영, Codex PR #8 코멘트 3건(P2) 반영 + 규칙 승격 2건. design 화면 4·5를 v2로 재작성했고 결정은 decisions.md 2026-09-04 두 항목 + 2026-09-05 두 항목. 테스트 319 → 377개(심판대 제거로 384에서 줄었다). 상세는 docs/plans/phase4-activity.md 결과.
  - **심판대는 사용자 화면에서 뺐다**(2026-09-05) — 참여가 안 나온다고 판단. 관리자로 옮기고 사유 시트만 상세 [정보 수정 제안]으로 살렸다. 아래 백로그 참조.
  - 실기기 미확인 1건: 리뷰 폼 textarea 위 CTA의 키보드 동작(시트와 같은 `--vvh`/`--kb` 기준으로 두었음).

## Phase 5 — 데스크탑 그릇 · 라우트 (design 화면 6~9)
- [x] 1024px: 좌측 패널 + 지도, 상세 패널 전환, 플로우 모달 480px, 호버 동기화 (패널은 2026-09-08 v3에서 **떠 있는 420px**가 됐다 — 아래 후속 2)
- [x] /place/[id] SSR 메타·진짜 404(~~proxy~~ → 로딩 경계 제거, decisions 2026-09-07) · /gu/[name] SSR, next/og 공유 카드 (얕은 /place/[id]·공유 딥링크는 Phase 2에서 선행)
- [x] Lighthouse CI 예산 추가 (모바일 LCP)
- 완료: 같은 컴포넌트가 두 그릇에서 렌더(중복 구현 없음), 데스크탑서 카드→상세→지도 동기화 동작
- 결과: ✅ 2026-09-07 — 갭 스윕 미구현 0(부분 1건·모호 1건 같은 날 수정·확정, 범위 밖 2건은 Phase 7), Playwright 1440×900·1280×800·1024×768 + 390×702·320×480, workerd 스모크(OG 75장 빌드 시 생성·정적 서빙, 진짜 404), security-review
- 후속(같은 날 `feat/assets-desktop`): **새우 에셋 투입** — 목 도형 SVG·카테고리 색점을 실제 사진·새우 아트로. 마커·카드 플레이스홀더, 파비콘·홈 아이콘, 제보 핀 속, 별점 마크(별 → 새우), 루트 OG·제보 완료 축하 아트. 선택 마커 잉크 링 → 흰 링 + 그림자, 현위치는 파란 점으로 확정. 커스텀 에셋 대기 8줄 → 3줄. 결정은 decisions.md 2026-09-07, 플랜·결과는 docs/plans/shrimp-assets.md.er 2회(반영 6건, 취약점 0), Lighthouse 실측 뒤 예산 확정(LCP error 12s), 워커 gzip 1.62MB, 테스트 410개. 상세는 docs/plans/phase5-desktop.md 결과.
- 후속 2(같은 브랜치, 2026-09-08): **데스크탑 리디자인(화면 6~9 v3)** — "모바일을 패널에 넣은 그릇이라 밋밋하다"는 판단으로 시안 4벌 비교 뒤 D 채택. 떠 있는 패널 420 · 칩만 지도 위(검색은 패널 안) · 사진 유무로 갈리는 혼합 카드(가격·역·평점·찜) · 이벤트 배너 · hover 사진 프리뷰 · 워드마크 에셋 · 버튼 커서 전수 수정. 결정은 decisions.md 2026-09-08, 플랜·결과는 docs/plans/desktop-redesign.md.

## Phase 5.5 — 막힌 입구 열기 · 관리자 화면 (spec 4.2·4.5 · design 화면 2)

"UI 먼저, 백엔드 나중"대로 Phase 6 전에 **사용자 화면에 남은 막힌 입구를 전부 열고**, 그 제출물이 도착할 `/admin`까지 만든다. 전수 조사와 근거는 decisions.md 2026-09-08, 플랜은 docs/plans/pending-flows.md.

- [x] 상세 7곳 실동작: 사진 올리기 · 영업시간 · 주소 · 대표 메뉴 · 사이드 · 가게 신고 · 사장님 요청
- [x] 이벤트 배너 404(링크 대상 없음) · 제보·리뷰 사진 실반영 · 홈 로딩 그릇 v3 · 상세 스켈레톤은 도달 불가임을 확인·기록(Phase 6에서 살아난다)
- [x] `/admin` **5탭**(사후 확인 · 신고·요청 · 수정 이력(되돌리기) · 검색 · 통계) — 브랜치 `feat/admin`, PR은 함께 올린다. 플랜·결과 docs/plans/admin.md
- [x] Lighthouse 점수 PR 코멘트(백로그에서 당겨옴 — 조건이 "다음 코드 PR"이었고 이 PR이 그것이다) — **발화 확인은 이 PR에서**
- 완료: 앱 전체에 "준비 중이에요" 0건, 갭 스윕 A항목(막힌 입구) 0건, `/admin` 5탭 동작
- 결과(`/admin`): ✅ 2026-09-08 — 커밋 15개, 테스트 490 → 497. security-reviewer 높음 1(자동 숨김 철회)·중간 4·낮음 5 반영, gap-sweeper 미구현 5·부분 7 반영. 상세는 docs/plans/admin.md 결과.
- 결과(상세 7곳 + 자잘한 4건): ✅ 2026-09-08 — 갭 스윕 안 닫힘 0·사용자 노출 "준비 중이에요" 0건, security-reviewer 중간 2·낮음 3·정보 3 반영, Playwright 320×480·390×656·390×702·1440×900, 테스트 422 → 446개. 상세는 docs/plans/pending-flows.md 결과. `/admin`은 다음 브랜치.

## Phase 5.6 — 까주기 테스트 `/test` (spec 8 · design 화면 11)

Phase 7 항목을 앞으로 당겼다(2026-09-09). 목 데이터로 만들 수 있는 마지막 사용자 화면이고, 새우철 런칭 바이럴 장치라 시즌 안에 서야 한다. 포맷 비교와 국내 사례 조사는 decisions.md 2026-09-09, 플랜은 docs/plans/peel-test.md.

- [x] 6문항 2축 → 4유형: 콘텐츠 JSON + 채점·궁합 판정(순수 함수) + `lib/data.ts` 추천 3종
- [x] 표지·문항 화면(`/test`, `/test/with/[type]`) + "결과 만드는 중"
- [x] 결과 화면 + 유형별 가게 3곳 + 공유 두 갈래(결과 카드 · 궁합 초대)
- [x] 궁합 결과(`/test/[type]/[other]`) + 취향 갈릴 때 구이·회 겸업 집 추천
- [x] OG 25장 빌드 시 생성 + sitemap + 이벤트 배너 `href` 복구(2026-09-08에 비워 둔 것)
- 완료: `/test` 네 라우트가 workerd에서 돌고 슬러그 밖은 진짜 404, 배너 → 테스트 → 결과 → 가게 상세가 한 바퀴, 갭 스윕 0건
- 결과: ✅ 2026-09-09 — 커밋 12개, 테스트 551 → 577개. 갭 스윕 미구현 0(부분 5건 반영), security-reviewer 높음·중간 0·낮음 2 반영, workerd 스모크(라우트 4개·404 3종·OG 25장), Playwright 390×702·390×656·320×480·1440×900. 화면은 사용자 판단으로 **이벤트 톤 v2**(틴트 바탕·흰 카드·등장 모션·유형 매트릭스)로 다시 썼다. 상세는 docs/plans/peel-test.md 결과. **캐릭터 아트 4장은 대기**(오면 `TYPE_ART` 4줄 교체)

## Phase 6 — 백엔드 교체 (플랜 docs/plans/phase6-backend.md — 결정 13개는 2026-09-09~10 사용자와 하나씩 확정, decisions 2026-09-10)
- [x] 스키마 확정(checkins 이벤트·reviews·bookmarks·profiles.is_admin·소프트 삭제·place_edits·rate_events) + RLS + **pgTAP RLS 테스트**
- [x] convert_seed.py **메뉴 정제**(이름 잔재·단위 재파싱 — 목 50곳 기준 단위 74% 미파싱, decisions 2026-09-08) + **서울 452 + 부산 190 + 광주권 145 ≈ 790곳 임포트**(needsReview는 숨긴 채 넣고 관리자 검수 필터에서 [복구], excluded.csv는 무시 — 2026-09-10) + 최근접역 서버 트리거(서울·부산·광주)
- [x] lib/data.ts → `lib/server/`(Server Action) + Supabase, **lazy 익명 auth** + 카카오 OAuth·콜백 서버 병합(~~linkIdentity~~)
- [x] Turnstile, Postgres 속도 제한(+ Cloudflare 바인딩 보조), Images 바인딩 업로드 → R2(~~Upstash·sharp·NCP~~), 프리뷰 읽기 전용 — 신고 3회는 **디스코드 알림 + 관리자 표시까지**(자동 숨김은 계속 보류, 2026-09-10)
- [x] /admin 5탭을 실 DB에 연결(서버 게이트 = 진짜 404), 디스코드 웹훅 알림, Sentry(마지막 커밋, 프리뷰 발화 미확인 시 Phase 7), 익명 정리 크론, 캐시(R2 + D1, `revalidateTag` 온디맨드만)
- [x] /admin 중복 의심 큐(`duplicateSuspectOf`) + 이전 가게 처리(합치기·리다이렉트 — spec 4.3 엣지) + 검수 필터
- [x] `/test` 참여 기록 테이블 + 집계 RPC(화면은 Phase 7) · 확인 0회 제보 핀 "○일 전 등록"(백로그에서 당김)
- [x] 런칭 전 보안 스윕 (쓰기 경로 × 검증·권한·제한·에러 표)
- [x] **사용자 콘솔 작업**(runbook 2절 — 2026-09-23 전부 완료: 카카오 왕복·병합·탈퇴·리뷰 작성/삭제·다녀왔어요·신고→디스코드 실채널·관리자 /admin·검수 복구 9/27. 제보 사진은 1MB 상한 버그 → `fix/photo-body-limit`): ~~Cloudflare R2 켜기~~(2026-09-17 완료, 버킷 2개 생성) · ~~카카오 개발자 앱~~(2026-09-17 완료, config push) · ~~Turnstile 위젯~~(2026-09-17 완료) · ~~디스코드 웹훅 URL~~(워커 secret) · ~~Sentry 프로젝트 → DSN~~(GH variable, 테스트 이벤트 200)(공개값, 채팅으로 줘도 됨 — 없으면 Sentry만 꺼진 채 배포됨) · ~~`supabase login` 승인 → 호스팅 프로젝트 생성~~(2026-09-16 완료, 시드 789 임포트) · GitHub variables 3개(NCP ID·Turnstile site·Sentry DSN) + secrets 2개(Supabase URL·publishable — 로그에 안 찍히게)는 값만 주면 내가 `gh variable/secret set` · 워커 secret 6개는 `wrangler secret put`
- 완료: 목 JSON 삭제해도 전 기능 동작, RLS 테스트 통과, 폰 머니패스 실 DB로 한 바퀴 → **코드 완료 2026-09-16**(플랜 "## 결과": vitest 556·pgTAP 94·advisors 0·리뷰 3종 반영). 카카오 왕복·~~프리뷰 발화~~(2026-09-21 별칭 URL + 읽기 전용 토스트 확인, decisions 같은 날)·폰 머니패스는 콘솔 작업 뒤 첫 PR·prod에서.

## 백로그 — 시점이 오면 집는다 (Phase 순서 밖)

판단할 데이터가 아직 없어 미룬 것들. 각 항목의 **집는 시점**이 조건이다.

- **[새로 들어온 집] 필터 되살리기** — 조건: 실제 제보가 **주 20건**을 넘거나, 런칭 후 "새로 생긴 집만 보고 싶다"는 요청이 들어올 때. 형태는 **패널이 아니라 필터**로 못 박았다(칩 하나 + `matchesChips` 케이스 하나, 반나절). 심판대(맞아요/달라요 패널)는 되살리지 않는다 — 근거는 decisions 2026-09-05. 지웠던 코드는 커밋 `cb32d18`, 되돌린 커밋은 `6e91a41`.
- ~~**제보 핀의 확인일 표시가 거짓이다**~~ → **Phase 6에서 닫는다**(2026-09-10). 확인일이 checkins에서 계산되면 확인 0회 핀은 값이 비고, 카드·상세가 "○일 전 **등록**"으로 말한다.
- **시즌 스탬프 → 레벨·배지** — 조건: 런칭 후 참여 데이터(다녀왔어요 재방문율)가 보일 때. 먼저 내 활동에 "이번 새우철 다녀온 집 N곳" 한 줄(확인 기록이 재료라 백엔드 추가 0, spec 8). **레벨을 제보·다녀왔어요에 거는 안**(2026-09-10 제안)은 보류 — 확인 신호가 곧 상품인데 위치 검증이 없어 레벨 동기가 신호를 오염시키고, 참여 대부분이 익명이며, 1인 운영에 곡선·배지·부정 감지가 따라온다(decisions 2026-09-10).
- **1024 경계 넘김 리센터** — 창 리사이즈·태블릿 회전으로 그릇이 바뀌면 첫 위치 맞추기가 다시 돌지 않는다(Codex PR #9 P2). 실측상 선택 마커는 양방향 모두 보이고, 가려지는 건 `/gu` 직접 진입 뒤 데스크탑→모바일 fitBounds의 아래 핀뿐. 조건: **태블릿 전용 배치를 들일 때 같이** (decisions 2026-09-07 Codex PR #9).
- **구글 로그인 추가** — 조건: 런칭 후 **로그인 시트를 띄웠는데 카카오로 안 넘어간 비율**이 높을 때. 지금은 카카오만이다(spec 5, decisions 2026-09-08) — 로그인이 필요한 건 리뷰 하나뿐이고 공급자가 둘이면 계정 중복·병합이 생긴다. 자체 회원가입은 하지 않는다.
- **리뷰 폼 키보드 동작 실기기 확인** — iOS에서 textarea 위 CTA가 키보드에 가리는지. 시트와 같은 `--vvh`/`--kb` 기준으로 뒀지만 미확인.
- **급증 디스코드 알림**(spec 5 스팸 2) — 조건: 기준(시간당 N건?)을 정할 제보·신고 데이터가 생길 때. 지금은 건별 알림 + 가게 신고 3회째 누적(2026-09-16 갭 스윕 #9).
- **최종 리뷰 백로그(2026-09-16 커밋 10a)** — 42501 매핑 통일(신고는 rate limited·확인은 place not found), 액션 단위 테스트 세트(supabase 클라이언트 목), supabase CLI npm 고정(`pnpm exec supabase`), `peel_results` 월 집계 후 정리 크론. 조건: Phase 7 하드닝과 함께.
- **핀 공유 카드를 요청 시 생성(2026-09-18 Paid 결정으로 가능해짐)** — 지금은 빌드 때 있던 가게만 카드가 있고 그 뒤 제보된 핀은 루트 카드로 간다(`placeOgImagePath`·`BUILD_AT`). Paid는 CPU 30초라 satori+resvg를 요청마다 돌리고 R2 캐시에 두면 된다. 조건: **Phase 7, 새 제보가 공유되기 시작할 때**.
- **워커 CPU 다이어트(2026-09-18 실측, decisions 같은 날)** — 조건: Paid로 가도 **홈 TTFB p50이 1초를 넘게 유지되거나 가게 2,000곳 초과**. ① 서버 Sentry(`@sentry/nextjs` Node SDK + OTel, 17MB 번들의 일부)를 `@sentry/cloudflare`로 바꾸거나 서버는 Discord 알림만으로 — 콜드 스타트 600~900ms의 첫 후보. ~~② 홈 RSC 페이로드 900KB(762곳 전체) → 마커용 경량 목록(id·좌표·카테고리·이름) + 카드는 보이는 만큼.~~ → **완료 2026-09-28 (PR #27, plan perf-diet B1·B2: 목록은 `PlaceSummary`, 카드 30장 점진 렌더 — prod RSC 881 → 549KB, DOM 3,454 → 810 노드)**. ③ 홈 HTML 캐시(태그 갱신)는 Paid 전제(재생성도 CPU 제한을 받는다). → **착수 2026-10-14 (plan docs/plans/home-isr.md: 홈·상세·구 ISR 3600 + OpenNext 캐시 가로채기 + 세션 SSR 되돌림 — 근거는 실사용자 2주: 한국 모바일 홈 LCP p75 4.2s, 첫 바이트 대기 p50 2.3s, 하루 24건이라 거의 매 요청 콜드)**.
- **보안 리뷰 백로그 4건(2026-09-16 중간 리뷰, decisions 같은 날)** — 조건: **Phase 7 런칭 준비에서 집는다**(런칭 전 하드닝). ① publishable 키 유출 대비 — GoTrue captcha(`[auth.captcha] turnstile`) + `signInAnonymously`에 captchaToken: 토큰이 1회용이라 지금의 서버 siteverify와 이중 검증이 안 되므로 구조를 바꿔야 한다(`rate_ok` fail-closed로 절반은 막았다). ② `reviews_public`의 `author_id`를 `is_mine`으로 대체(익명에게 auth uid 노출 안 함). ③ 카카오 닉네임 초기값을 폼과 같은 정규화·금칙어 검사로(트리거). ④ Turnstile siteverify `hostname` 검증 — 더미 키의 hostname 확인 뒤.

## Phase 7 — 런칭 준비 (결정 10건 확정 2026-09-22, **런칭 9-26** — 남은 일 전수·플랜은 docs/plans/phase7-launch.md)
- [x] ~~도메인 연결~~(2026-09-17 `새우맵.kr` — Phase 6 PR에 포함, 외부 서비스 4곳 호스트명 추가는 runbook 3d), ~~서치어드바이저~~(네이버 + 구글 둘 다 소유 확인 2026-09-23, D9), ~~축제 페이지~~(**런칭 후** — spec 8과 맞춤, D3), ~~시즌 카운터 실데이터~~(Phase 6 `season_stats`로 이미 실데이터, D5) (까주기 테스트는 Phase 5.6에서 당겨 만들었다; `/test` 참여자 수 화면은 런칭 후, D4)
- [x] ~~보안 하드닝 ②③④ + 리뷰 백로그 + 소스맵 배선~~(PR #18 머지·db push 2026-09-23) · ~~`/privacy`·`/terms` + 링크 자리 + keepalive 알림~~(PR #19 머지·발화 2026-09-23, D1·D1b·D1c·D7) · ~~런칭 전 추가 3건~~(폰 머니패스에서 발견: #21 사진 1MB + 폰 리사이즈, #22 Turnstile 예비 토큰 6~7초 → 1초, #23 흰 타일 — 2026-09-24)
- [x] ~~HSTS~~(D6, 대시보드 — 2026-09-23 켬, `max-age=2592000` = 1개월(대시보드 최소 단위), preload 끔, No-Sniff 켬. `curl -sI`로 헤더 확인. Codex PR #20: 미완 항목은 체크 줄에 섞지 않는다)
- [x] ~~**분석 켜기**~~: GA4 측정 ID `G-3ZRVFRV7P9` 등록 + deploy 배선(실시간 1건 확인) · Cloudflare Web Analytics 자동 설정(비컨 주입 확인) — 2026-09-23. 방침에 고지, 동의 배너 없음(D2 2026-09-22)
- [ ] SNS 채널·판단 숫자·태그라인·신규 패널 이름 확정 (spec 9장) — 런칭 글 전까지
