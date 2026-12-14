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

## 만든 배경

야장맵·거지맵처럼 한 가지 주제로 가게를 모은 "○○맵"이 유행하던 때, 제가 좋아하는 새우구이·생새우회로 같은 지도를 만들어 보기로 했습니다.

새우구이 지도에는 다른 지도에 없는 문제가 하나 있습니다. 철이 있는 메뉴라서, 가게 정보는 어디에나 있어도 그 집이 **지금도** 새우를 하는지는 아무도 확인해 주지 않습니다. 그래서 다녀왔어요·제보·리뷰·사진 같은 모든 사용자 활동이 그 가게의 **확인일**을 갱신하게 하고, 화면에는 "○일 전 확인"으로 보여 줍니다.

가게 목록은 직접 모아 눈으로 검수했습니다. 서울 421곳으로 시작해 부산·광주권을 더해 약 790곳이 됐습니다. 혼자 만든 프로젝트이고, 기획·디자인 토큰·백엔드·배포·운영 문서가 전부 이 리포에 있습니다.

## 한눈에 보기 (2026-12 기준)

| 항목 | 값 |
| --- | --- |
| 수록 가게 | 약 790곳 (서울 · 부산 · 광주권) |
| 개발 기간 | 26일 (2026-09-01 시작 → 09-26 런칭). 첫날 Workers 배포, 9일째 전 화면(목 데이터), 18일째 백엔드 연결. 런칭 뒤 성능 · SEO 보강 |
| 테스트 | Vitest 641개 (59파일) · pgTAP 127개 (RLS · 권한 · RPC) |
| 머지된 PR | 31개. main에 직접 push를 막아 두고 PR로만 바꿉니다 |
| 월 운영비 | Cloudflare Workers $5 + 도메인. Supabase · R2는 무료 한도 안 |
| 홈 JS | gzip 303KB. 330KB를 넘으면 CI가 실패합니다 |

## 주요 기능

- **지도 탐색** — 클러스터 마커, 사이드 메뉴(머리버터구이 · 라면 · 볶음밥) 칩 필터, 가게·동네 검색, 가까운순 · 최근 확인순 정렬. 가게마다 최근접 지하철역 · 출구 · 호선 배지.
- **다녀왔어요** — 로그인 없이 한 번 눌러 확인. 핀당 하루 1회, 낙관적 업데이트와 실패 롤백.
- **제보** — 지도에 핀을 찍고 4단계로 새 가게 등록. 구는 핀 좌표를 경계 데이터로 판정해 자동으로 채웁니다.
- **리뷰 · 사진** — 새우 모양 별점, 사진은 가게당 10장. 익명으로 쓰다가 카카오 로그인하면 기록이 승계됩니다.
- **공유 · SEO** — `/place/[id]` · `/gu/[name]` 링크, 빌드 시 생성하는 OG 카드, JSON-LD, sitemap.
- **까주기 테스트 `/test`** — 6문항 성향 테스트와 가게 추천. 바이럴용 장치.
- **운영** — `/admin` 검수 · 신고 · 수정 제안 5탭, 신고 3회째 디스코드 알림, 사장님 삭제 요청 창구, 약관 · 개인정보처리방침.

## 기술 스택

| 영역 | 선택 | 이유 |
| --- | --- | --- |
| 프레임워크 | Next.js 16 (App Router, Server Actions) · React 19 · TypeScript 6 (`@tsconfig/strictest`) | 쓰기는 Server Action 한 문으로 모으고, 페이지는 ISR로 캐시하려고 |
| 스타일 | Tailwind CSS 4 · Pretendard | 디자인 토큰을 CSS 변수로 두고 임의값을 금지. Figma 변수와 1:1 |
| 지도 | 네이버 지도 SDK (react-naver-maps) · supercluster | 국내 지도 품질. 클러스터링은 클라이언트에서 |
| 데이터 | Supabase (Postgres · RLS · Auth 익명 + 카카오) | Postgres · GoTrue · PostgREST만 써서 셀프호스팅으로 옮길 수 있게 |
| 호스팅 | Cloudflare Workers (OpenNext) · R2 · D1 · Durable Objects · Images · Turnstile | egress 무료, 한도를 넘으면 과금이 아니라 에러. Vercel 과금 사고 사례를 먼저 보고 골랐습니다 ([결정](docs/decisions.md#2026-09-01--호스팅-변경-cloudflare-workers-선先채택-당일-vercel-hobby-유지-결정-뒤집음)) |
| 품질 | Vitest + Testing Library · pgTAP · ESLint (boundaries, jsx-a11y) · Lighthouse CI · Gitleaks · Sentry | 경계와 예산을 CI가 기계적으로 막게 |

## 아키텍처

<p align="center">
  <img src="docs/images/architecture.png" width="900" alt="아키텍처 — 페이지 요청은 Cloudflare Workers의 캐시 가로채기가 먼저 받아, ISR 캐시에 있으면 Next 서버 없이 응답하고 없으면 lib/server가 렌더한다. 브라우저의 컴포넌트는 lib/data.ts만 부르고 Server Action으로 lib/server에 닿는다. 쓰기는 write-gate(프리뷰 차단 → IP 속도 제한 → Turnstile → IP 해시 + DB 트리거 → 행위자 대조)를 지나 Postgres RLS가 마지막으로 막고, 성공하면 캐시 태그를 만료시킨다. 사진은 Images 바인딩으로 재인코딩해 R2에 두고, 오류는 Sentry, 제보·신고 알림은 Discord로 간다.">
</p>

요청은 두 길로 들어옵니다.

- **페이지**(홈 · 가게 상세 · 구 목록)는 캐시된 완성본을 내보냅니다. 캐시에 있으면 Next 서버를 깨우지 않고 바로 응답하고, 1시간이 지나면 낡은 것을 먼저 주고 뒤에서 다시 만듭니다. 누가 쓰기를 하면 관련 캐시가 만료돼 다음 요청이 새로 만듭니다.
- **로그인 상태 · 찜 · 쓰기**는 사람마다 다르므로 HTML에 넣지 않고, 화면이 뜬 뒤 Server Action으로 오갑니다.

컴포넌트는 `lib/data.ts`만 알고, Supabase를 아는 파일은 `lib/server/`뿐입니다(`server-only`). 이 경계는 eslint-plugin-boundaries가 import 단위로 막습니다. 사진은 R2에 두고 DB에는 키만 저장하며 `/photos/<key>` 라우트가 서빙합니다.

## 설계 결정 3가지

결정 전체는 [docs/decisions.md](docs/decisions.md)에 날짜순으로 이유와 함께 있습니다. 그중 세 개만 골랐습니다.

### 1. 모든 쓰기는 서버의 한 문을 지난다

로그인 없이 쓰는 서비스라 스팸을 막을 자리가 필요했습니다. 브라우저가 DB를 직접 부르면(supabase-js) 봇 확인 · 속도 제한 · 이미지 재인코딩 중 어느 것도 강제할 수 없습니다. 그래서 브라우저에는 supabase-js를 싣지 않고, 모든 쓰기가 서버의 `write-gate` 한 곳을 지나게 했습니다.

순서는 프리뷰 차단 → IP 속도 제한(60초에 20회) → Turnstile 사람 확인 → IP 해시 + DB 트리거 속도 제한 → 행위자 대조(브라우저가 보낸 사용자와 쿠키의 사용자가 같은지)이고, 마지막은 Postgres RLS가 막습니다. RLS · 권한 · RPC는 pgTAP 127개로 고정했고, `supabase db advisors` 경고 0건이 CI 기준입니다. 익명 계정은 첫 쓰기 때 만들어서, 구경만 하는 방문자가 Auth 사용자 수 한도를 쓰지 않게 했습니다. → [결정 2026-09-10](docs/decisions.md#2026-09-10--phase-6-백엔드-결정-13개를-사용자와-하나씩-확정-플랜-docsplansphase6-backendmd)

### 2. 실험실 수치가 아니라 실사용자 수치로 판단한다

런칭 직후에는 실험실 측정(Playwright, 폰 화면 390×702, 콜드 로드)으로 큰 것부터 잘라 홈 LCP를 2.5s까지 줄였습니다. 그런데 2주 뒤 실사용자 수치를 보니 한국 모바일 홈 LCP p75는 4.2s였고, 그중 절반이 **첫 바이트가 오기 전**이었습니다(대기 p50 2.3s). 한국에서 오는 요청이 하루 24건뿐이라 거의 모든 요청이 잠든 워커를 깨우는 콜드 스타트였고, 프론트를 더 깎아도 닿지 않는 구간이었습니다.

그래서 홈 · 상세 · 구 페이지를 캐시된 완성본(ISR)으로 바꿨습니다. 캐시에 있으면 17MB짜리 Next 서버를 불러오지 않고 응답합니다. 대가로 사람마다 다른 로그인 · 찜 상태를 HTML에서 빼야 했고, 그 값이 "아직 모름"인 구간이 새로 생겼습니다(3번의 두 번째 예). <!-- TODO(PR 전): 배포 뒤 실사용자 수치 한 문장 --> → [결정 2026-10-14](docs/decisions.md#2026-10-14--실사용자-2주-수치-한국-모바일-홈-lcp-p75-42s-절반이-첫-바이트-전--홈상세구를-isr--캐시-가로채기로-plan-docsplanshome-isrmd) · [플랜과 실측](docs/plans/home-isr.md)

### 3. 리뷰가 같은 지적을 두 번 하면 규칙으로 올린다

리뷰(Codex 자동 리뷰 · 보안 · 스펙 대조 에이전트)가 찾은 버그는 고치는 데서 끝내지 않습니다. 같은 종류가 두 번 나오면 `CLAUDE.md`나 린트 규칙으로 올려, 다음 작업부터는 처음부터 막습니다. 두 가지 예입니다.

- **쓰기는 await 전에 사용자를 잡는다.** 찜에 지연을 넣으면서 `await` 뒤에 세션을 읽는 회귀가 생겼습니다. 그 사이 로그아웃하면 이전 사용자의 요청이 새 사용자의 데이터를 건드리고, 화면 쪽 가드는 응답만 버릴 뿐 이미 일어난 쓰기는 못 되돌립니다. "지금의 반대"(토글) 대신 원하는 상태를 받게(`set(id, wanted)`) 바꿔 연타에도 결과가 같게 하고, 세션은 await 전에 잡아 서버가 쿠키의 사용자와 대조하게 했습니다. → [결정 2026-09-08](docs/decisions.md#2026-09-08--codex-pr-10-코멘트-3건-전부-반영--규칙-승격-1건)
- **"모름"과 "없음"을 가른다.** ISR로 세션이 HTML에서 빠지자, 아직 안 읽은 세션을 `null`(= 비로그인)로 읽는 버그가 한 PR에서 세 번 나왔고 리뷰가 한 라운드에 하나씩 찾아냈습니다. 하나씩 고치는 대신 세션 상태를 `loading · error · ready` 세 갈래 타입(판별 유니온)으로 바꿔, 고칠 곳 6개를 컴파일러가 찾게 했습니다. → [결정 2026-10-14](docs/decisions.md#2026-10-14--실사용자-2주-수치-한국-모바일-홈-lcp-p75-42s-절반이-첫-바이트-전--홈상세구를-isr--캐시-가로채기로-plan-docsplanshome-isrmd)

## 개발 방식

- **플랜 → 승인 → 짧은 브랜치 → PR.** 기능마다 `docs/plans/`에 바꿀 파일과 검증 방법을 먼저 쓰고, 끝나면 같은 파일에 결과(수치 · 테스트 수 · 계획에서 바뀐 것)를 남깁니다.
- **CI가 머지 조건.** pgTAP → 생성 타입 일치 → advisors 0건 → typecheck · lint · test · Gitleaks → OpenNext 빌드 → workerd 스모크 → JS 예산 → Lighthouse. main에 머지되면 자동 배포합니다.
- **리뷰는 자동 + 사람.** PR마다 Codex 자동 리뷰와 보안 · 스펙 대조 에이전트를 돌리고, 코멘트는 사람이 골라 반영합니다. 같은 지적이 두 번 나오면 규칙으로 올립니다(설계 결정 3).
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
app/            라우트 — home · place/[id] · gu/[name] · test · admin · privacy · terms · photos 서빙 · auth 콜백 · keepalive
components/     화면 단위 컴포넌트 — map · place-detail · report · review · activity · admin · ui …
lib/data.ts     컴포넌트가 아는 유일한 데이터 문
lib/server/     Supabase · 쓰기 게이트 · Turnstile · 사진 · 알림 (server-only)
supabase/       마이그레이션 5개 · pgTAP 테스트 9파일 · 시드
scripts/        시드 변환 · 최근접역 계산(OSM) · 구 경계 · 성능 프로브 · 실사용자 수치(RUM) · 스모크
docs/           spec(기획) · design(화면 · 토큰) · decisions(결정 로그) · roadmap · runbook · plans/
```

## 데이터 출처

- 최근접 지하철역 · 출구: © OpenStreetMap contributors, Overpass API (ODbL). 시드 시점과 DB 트리거에서 계산해 저장합니다.
- 서울 구 경계: [southkorea/seoul-maps](https://github.com/southkorea/seoul-maps) (Apache-2.0), Douglas-Peucker 20m로 단순화.
- 가게 약 790곳: 직접 수집 · 검수한 초기 데이터. 이후는 사용자 제보 · 확인으로 갱신합니다.
- 지도 타일 · 검색: 네이버 지도 SDK. 응답은 저장하지 않습니다.
