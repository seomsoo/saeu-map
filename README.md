<p align="center">
  <img src="public/wordmark.webp" width="120" alt="새우맵">
</p>

<p align="center">
  전국 새우구이 가게 약 790곳을 지도에서 찾고, 다녀온 사람이 "지금도 되는 집"인지 갱신하는 모바일 웹
</p>

<p align="center">
  <a href="https://xn--r02bv8jvof.kr">새우맵.kr</a> ·
  <a href="docs/spec.md">기획서</a> ·
  <a href="docs/decisions.md">결정 로그</a> ·
  <a href="docs/runbook.md">운영 런북</a>
</p>

<p align="center">
  <img src="docs/images/mobile-home.png" width="220" alt="모바일 지도 메인 — 클러스터 마커와 바텀시트 목록">
  <img src="docs/images/desktop-home.jpg" width="660" alt="데스크탑 지도 메인 — 떠 있는 좌측 패널과 풀블리드 지도">
</p>

## 소개

새우구이·생새우회를 파는 가게를 지도에 모았습니다. 가게 정보 사이트는 많지만 "지금도 새우를 하는지"는 아무도 보장하지 않습니다. 그래서 모든 사용자 활동(다녀왔어요·제보·리뷰·사진)이 그 가게의 **확인일**을 갱신하고, 화면에는 "○일 전 확인"으로만 보여 줍니다.

1인 프로젝트입니다. 기획·디자인 토큰·백엔드·배포·운영 문서가 전부 이 리포에 있습니다.

| 항목                         | 값                                                                                                                   |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| 수록 가게                    | 약 790곳 (서울 · 부산 · 광주권)                                                                                      |
| 기간                         | 26일 (2026-09-01 ~ 09-26 런칭) — 첫날 Workers 배포, 9일째 전 화면(목 데이터), 18일째 백엔드 연결. 이후 성능·SEO 보강 |
| 테스트                       | Vitest 620개 (58파일) · pgTAP 127개 (RLS · 권한 · RPC)                                                               |
| 머지된 PR                    | 29개, 전부 자동 리뷰 + CI 통과                                                                                       |
| 월 운영비                    | Cloudflare Workers $5 + 도메인. Supabase · R2는 무료 한도 안                                                         |
| 첫 로드 (prod, 390×702 콜드) | LCP 2.5s · 홈 JS gzip 302KB                                                                                          |

## 주요 기능

- **지도 탐색** — 클러스터 마커, 사이드 메뉴(머리버터구이 · 라면 · 볶음밥) 칩 필터, 가게·동네 검색, 가까운순 · 최근 확인순 정렬. 가게마다 최근접 지하철역 · 출구 · 호선 배지.
- **다녀왔어요** — 로그인 없이 한 번 눌러 확인. 핀당 하루 1회, 낙관적 업데이트와 실패 롤백.
- **제보** — 지도에 핀을 찍고 4단계로 새 가게 등록. 구는 핀 좌표를 경계 데이터로 판정해 자동으로 채웁니다.
- **리뷰 · 사진** — 새우 모양 별점, 사진은 가게당 10장. 익명으로 쓰다가 카카오 로그인하면 기록이 승계됩니다.
- **공유 · SEO** — `/place/[id]` · `/gu/[name]` 링크, 빌드 시 생성하는 OG 카드, JSON-LD, sitemap.
- **까주기 테스트 `/test`** — 6문항 성향 테스트와 가게 추천. 바이럴용 장치.
- **운영** — `/admin` 검수 · 신고 · 수정 제안 5탭, 신고 3회째 디스코드 알림, 사장님 삭제 요청 창구, 약관 · 개인정보처리방침.

## 기술 스택

| 영역       | 선택                                                                                                 | 이유                                                             |
| ---------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| 프레임워크 | Next.js 16 (App Router, Server Actions) · React 19 · TypeScript 6 (`@tsconfig/strictest`)            | 읽기·쓰기를 서버 액션 한 문으로 모으기 위해                      |
| 스타일     | Tailwind CSS 4 · Pretendard                                                                          | 디자인 토큰을 CSS 변수로 두고 임의값을 금지. Figma 변수와 1:1    |
| 지도       | 네이버 지도 SDK (react-naver-maps) · supercluster                                                    | 국내 지도 품질. 클러스터링은 클라이언트에서                      |
| 데이터     | Supabase (Postgres · RLS · Auth 익명 + 카카오)                                                       | Postgres · GoTrue · PostgREST만 써서 셀프호스팅으로 옮길 수 있게 |
| 호스팅     | Cloudflare Workers (OpenNext) · R2 · Images · D1 · Turnstile                                         | egress 무료, 한도 초과가 과금이 아니라 에러인 구조               |
| 품질       | Vitest + Testing Library · pgTAP · ESLint (boundaries, jsx-a11y) · Lighthouse CI · Gitleaks · Sentry | 경계와 예산을 CI가 기계적으로 막게                               |

## 아키텍처

<p align="center">
  <img src="docs/images/architecture.png" width="900" alt="아키텍처 — 브라우저의 컴포넌트는 lib/data.ts만 부르고, Server Action으로 Cloudflare Workers의 lib/server/actions.ts에 닿는다. 읽기는 바로 Supabase Postgres로, 쓰기는 write-gate(프리뷰 차단 → IP 속도 제한 → Turnstile → IP 해시 + DB 트리거)를 지나 RLS가 마지막으로 막는다. 사진은 Images 바인딩으로 재인코딩해 R2에 두고, 오류는 Sentry, 신고 3회째는 Discord로 간다.">
</p>

컴포넌트는 `lib/data.ts`만 알고, Supabase를 아는 파일은 `lib/server/`뿐입니다(`server-only`). 이 경계는 eslint-plugin-boundaries가 import 단위로 막습니다. 사진은 R2에 두고 DB에는 키만 저장하며 `/photos/<key>` 라우트가 서빙합니다. 캐시는 온디맨드 `revalidateTag`만 씁니다.

## 설계 결정 5가지

결정 전체는 [docs/decisions.md](docs/decisions.md)에 날짜순으로 이유와 함께 있습니다. 그중 다섯 개만 추렸습니다.

### 1. 브라우저에 supabase-js를 싣지 않는다

쓰기마다 봇 확인 · 속도 제한 · 이미지 재인코딩 · 알림이 붙어야 하는데, 브라우저가 DB를 직접 부르면 그중 하나도 강제할 수 없습니다. 그래서 컴포넌트는 `lib/data.ts`만 알고, 그 뒤의 `lib/server/`가 Server Action으로 Supabase를 부릅니다. 이 경계는 eslint-plugin-boundaries가 import 단위로 막습니다. 대가는 공개 읽기도 액션을 한 번 거친다는 것입니다. → [결정 2026-09-10](docs/decisions.md#L750)

### 2. 쓰기는 네 겹의 문을 지난다

로그인 없이 쓰는 서비스라 스팸 표면이 넓습니다. 모든 쓰기는 `write-gate` 한 곳에서 프리뷰 차단 → Cloudflare 속도 제한(IP당 60초 20회) → Turnstile 검증 → IP 해시 + DB 트리거 속도 제한 순으로 통과하고, 마지막은 Postgres RLS가 막습니다. RLS · 권한 · RPC는 pgTAP 127개로 고정했고 `supabase db advisors` 0건이 CI 기준입니다. 익명 계정은 첫 쓰기 때만 만들어 방문만으로 MAU를 태우지 않습니다. → [결정 2026-09-10](docs/decisions.md#L750)

### 3. 호스팅은 Vercel 대신 Cloudflare Workers

Vercel 요금 폭탄 사례(ISR 남용, 봇 트래픽, 지출 상한 미설정)를 먼저 조사하고, egress 무료에 한도 초과가 과금이 아니라 에러인 Workers를 골랐습니다. 프리뷰에서 Free 플랜의 CPU 10ms 한도에 걸려 503이 났고, 원인(콜드 스타트 + 홈 페이로드)을 실측한 뒤 Paid $5로 올렸습니다. → [2026-09-01](docs/decisions.md#L48) · [2026-09-18](docs/decisions.md#L934)

### 4. 쓰기 함수는 await 전에 행위자를 잡고, 토글 대신 원하는 상태를 받는다

찜에 지연을 넣으면서 `await` 뒤에 세션을 읽는 회귀를 만들었고, 자동 리뷰가 잡았습니다. 그 사이 로그아웃하면 이전 사용자의 요청이 새 사용자의 데이터를 건드리고, 화면 가드는 응답만 버릴 뿐 이미 일어난 쓰기는 못 되돌립니다. `toggle(id)`를 `set(id, wanted)`로 바꿔 멱등하게 만들고, 가게별 요청 순번으로 늦은 응답을 버렸습니다. 같은 종류 지적이 두 번 나와 프로젝트 규칙으로 승격했습니다. → [결정 2026-09-08](docs/decisions.md#L575)

### 5. 성능은 측정한 뒤 예산으로 고정한다

런칭 뒤 Playwright로 콜드 로드 타임라인을 재고 큰 것부터 잘랐습니다. zod 로케일 86KB 제거, 목록은 요약형으로, 세션은 SSR로, 지도 SDK는 link preload, 카드 30장 뒤는 점진 렌더. 그 결과 홈 JS gzip 397 → 302KB, RSC 페이로드 881 → 549KB, LCP 4.2 → 2.5s (prod, 390×702 콜드). CI가 JS 330KB · 모바일 LCP 예산을 넘으면 실패합니다. → [플랜과 실측](docs/plans/perf-diet.md)

그 밖에 — 사진은 폰에서 1200px webp로 줄여 보내고 서버가 다시 만들어 R2에 저장하며 DB에는 키만 둡니다. 네이버 · 카카오 API 응답은 저장하지 않고 화면에 그리는 동안만 씁니다. 한글 도메인은 기계용 퓨니코드와 사람용 표기를 분리했습니다.

## 개발 방식

- **플랜 → 승인 → 짧은 브랜치 → PR.** 기능마다 `docs/plans/`에 바꿀 파일과 검증 방법을 먼저 쓰고, 끝나면 같은 파일에 결과(수치 · 테스트 수 · 계획에서 바뀐 것)를 남깁니다.
- **CI가 머지 조건.** pgTAP → 생성 타입 일치 → advisors 0건 → typecheck · lint · test · Gitleaks → OpenNext 빌드 → workerd 스모크 → JS 예산 → Lighthouse. PR마다 프리뷰 워커를 올리고 main 머지 시 자동 배포합니다.
- **리뷰는 자동 + 사람.** PR마다 Codex 자동 리뷰와 보안 · 스펙 대조 에이전트를 돌리고, 코멘트는 사람이 선별해 반영합니다. 같은 지적이 두 번 나오면 고치는 대신 린트 · 규칙으로 승격합니다.
- **AI 코딩 도구를 썼고, 통제 방식이 리포에 있습니다.** `CLAUDE.md`에 절대 규칙 7개와 컨벤션을, `AGENTS.md`에 리뷰 기준을 두고, 결정은 전부 `docs/decisions.md`에 이유와 함께 남겼습니다. Phase가 끝날 때마다 스펙 · 디자인 문서를 전수 대조해 미구현 0건을 완료 조건으로 삼았습니다.

## 로컬 실행

Node 22, pnpm, Docker Desktop, Supabase CLI가 필요합니다.

```bash
pnpm install
cp .env.example .env.local   # 주석대로 채웁니다. 네이버 지도 Client ID + pnpm db:start가 찍어 주는 로컬 Supabase 값
pnpm db:start                # 로컬 Supabase (마이그레이션 + 샘플 61곳 시드)
pnpm dev                     # http://localhost:3000
```

```bash
pnpm typecheck && pnpm lint && pnpm test   # 전체 검증
pnpm db:test                               # pgTAP
pnpm preview                               # 실제 Workers 런타임 (:8787)
```

## 구조

```
app/            라우트 — home · place/[id] · gu/[name] · test · admin · privacy · terms · photos 서빙 · auth 콜백
components/     화면 단위 컴포넌트 — map · place-detail · report · review · activity · admin · ui …
lib/data.ts     컴포넌트가 아는 유일한 데이터 문
lib/server/     Supabase · 쓰기 게이트 · Turnstile · 사진 · 알림 (server-only)
supabase/       마이그레이션 5개 · pgTAP 테스트 9파일 · 시드
scripts/        시드 변환 · 최근접역 계산(OSM) · 구 경계 · 성능 프로브 · 스모크
docs/           spec(기획) · design(화면 · 토큰) · decisions(결정 로그) · roadmap · runbook · plans/
```

## 데이터 출처

- 최근접 지하철역 · 출구: © OpenStreetMap contributors, Overpass API (ODbL). 시드 시점과 DB 트리거에서 계산해 저장합니다.
- 서울 구 경계: [southkorea/seoul-maps](https://github.com/southkorea/seoul-maps) (Apache-2.0), Douglas-Peucker 20m로 단순화.
- 가게 약 790곳: 직접 수집 · 검수한 초기 데이터. 이후는 사용자 제보 · 확인으로 갱신합니다.
- 지도 타일 · 검색: 네이버 지도 SDK. 응답은 저장하지 않습니다.
