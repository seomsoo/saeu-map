# 홈·상세·구 페이지를 캐시에서 내보내기 — ISR + 캐시 가로채기 (2026-10-14)

**상태: 구현·프리뷰 발화·리뷰 반영 끝(2026-10-14), PR 리뷰 대기.** 브랜치 `perf/home-isr`. 사용자 결정 2026-10-14 "그렇게 하자" — 실사용자 2주 수치를 본 뒤 큰 방향(홈 HTML 캐시 + 세션 SSR 되돌림 + 프론트 소소 4건 동봉)을 승인했고, 세부는 이 파일로 확정한다.

커밋 순서(한 턴 = 하나): C1 플랜·문서 정리 → C2 세션·찜 SSR 제거 → C3 세 페이지 ISR → C4 OpenNext 큐·가로채기 → C5 keepalive 라우트 → C6 스모크·runbook·RUM 스크립트 → C7 SDK·지오코더 preload → C8 테스트 그림 preload·캐시 헤더 → 프리뷰 발화 검증 → "## 결과"(배포 2주 뒤).

## Context

### 실사용자 2주 (Cloudflare Web Analytics · Workers GraphQL, 2026-09-29~10-13, 한국)

perf-diet(09-28 배포)의 S2·S3 빈칸을 2026-10-14에 채웠다(수치는 docs/plans/perf-diet.md "## 결과" 표에도). 방법은 `scripts/rum-probe.py`(C6에서 리포에 둔다 — 같은 방법이어야 비교다).

| 홈 기준 | 모바일 | 데스크탑 |
|---|---|---|
| LCP p50 / p75 / p90 | 3.5 / **4.2** / 4.8s | – / – / 3.0s |
| 첫 그림(FCP) p75 | 2.7s(Web Vitals, n=560) · 4.5s(Navigation Timing, n=90) | 2.5~3.0s |
| 첫 바이트 대기(requestTime) p50 / p75 | **2.3 / 3.5s** | 0.04 / 1.35s |
| 연결(TLS) p75 | 0.72s | 0.15s |
| 페이지 로드 완료 p75 | 7.1s | 4.4s |

- **LCP 요소는 지도 타일**(`div.absolute.inset-0.z-0 … img`, `/styles/basic/…@2x.png`) — 09-25 추정과 같다.
- 브라우저별 LCP p75: 삼성 인터넷 4.8s · 모바일 사파리 4.2s · 크롬 3.0s. "Unknown"(카톡 인앱 추정)이 절반.
- 서버: 한국 사용자가 맞는 **ICN 워커 응답 p50 0.71s · p90 0.97s · CPU p50 0.6s**. 한국 요청 2주 333건 = **하루 24건** → 거의 매 요청이 콜드. 전체 워커 CPU p50은 682ms(배포 전 6일 154ms — 런칭일 몰림으로 따뜻했을 뿐).
- 표본은 샘플링 추정이라 10% 단위로 흔들리고, LCP가 0으로 빠진 이벤트가 섞여 p50 일부는 못 믿는다. **홈 p75·LCP 요소·첫 바이트 대기**는 믿을 만하다.
- Smart Placement는 여전히 미적용(콜로 분포 IAD 631 · LAX 580 · EWR 405 … — 봇·keepalive가 대부분).

### 읽는 법

폰 사용자의 4초: 연결 0.7s + 첫 바이트 대기 2.3s(p50) → **흰 화면 ~3초** → HTML·스켈레톤 → JS·SDK·타일 → 지도(LCP 4.2s). 워커 자체는 0.7s인데 브라우저는 2.3s를 기다린다 — 차이는 **콜드 스타트**(워커 깨우기 0.6~0.9s, decisions 2026-09-18 실측; 응답 시간 통계엔 안 잡힌다)와 모바일 망이다. 프론트 손질(09-28 perf-diet, 그리고 이 플랜의 C7·C8)은 LCP를 0.3~0.5s 당길 뿐 첫 바이트 전 2~3초엔 닿지 않는다.

### 왜 지금까지 안 했나 (decisions 요약)

1. 2026-09-01 — 정적 프리렌더면 "이번 주"·"○일 전"이 배포 시각에 얼어 `connection()`으로 요청 시 렌더. **그때 "Phase 5~6에서 캐시 전략으로 이 결정을 대체한다"고 예고**했으나 Phase 6은 데이터만 캐시했다(ISR 과금 사례의 공포, 같은 날 비용 정책).
2. 2026-09-18 — 503 원인이 콜드 스타트 + 홈 페이로드. "홈 HTML 캐시"는 대안 목록에 있었지만 "측정 전엔 불확실, 반나절 이상"이라 Paid로 가고 **1~2주 실사용자 수치 뒤 결정**으로 미룸. 그 수치가 위다.
3. 2026-09-25 A3 — 첫 로드 POST를 없애려 세션·찜을 SSR HTML에 실음 → HTML이 사람마다 달라져 캐시 불가. 캐시와의 충돌은 그때 적지 않았다.

### OpenNext Cloudflare 1.20.5 확인 (docs `/cloudflare/caching` + 설치본 2026-10-14)

- **시간 기반 revalidate는 큐 필수**: `doQueue`(Durable Object `DOQueueHandler`, `new_sqlite_classes` 마이그레이션, `WORKER_SELF_REFERENCE` 서비스 바인딩 — 후자는 이미 있다). 메모리 큐는 "프로덕션 부적합", `direct`는 `wrangler dev` 전용. 온디맨드만 쓰면 큐가 필요 없지만, **now 상한 1시간 약속**엔 시간 기반이 필요하다(쓰기가 드물면 now가 며칠 낡는다).
- **`enableCacheInterception: true`**(`defineCloudflareConfig` 최상위 옵션) — 캐시된 ISR/SSG 응답을 NextServer 없이 낸다. 생성된 `.open-next/worker.js`는 `server-functions/default/handler.mjs`(17MB)를 **동적 import**하므로, 가로채기 히트는 그 로드를 건너뛴다 = decisions 09-18이 지목한 콜드 스타트 주범(handler.mjs 지연 로딩 600~900ms)을 피한다. PPR과 비호환(안 쓴다). 미스·서버 액션(POST)은 지금처럼 Next 서버를 탄다.
- regional cache `long-lived`(이미 켜져 있음): ISR 응답을 콜로 Cache API에 ≤30분 재사용, 히트 때도 D1 태그 캐시를 본다(`bypassTagCacheOnCacheHit` 기본 false) → 쓰기의 `updateTag` 뒤 다음 요청이 재생성. `cachePurge` 오버라이드는 불필요(태그 우회를 켤 때만).
- **CDN 층은 없다**: Workers가 돌려준 응답은 Cloudflare CDN이 캐시하지 않는다(사진 B3ⓐ와 같은 이유). "엣지 캐시" = 워커 안의 Cache API(regional) + 가로채기. 워커 아이솔레이트는 뜨지만 작은 진입 모듈만 평가한다.

## 변경

| # | 무엇 | 파일 | 기대·근거 |
|---|---|---|---|
| C1 | **플랜·문서 정리**(코드 0): 이 파일 · perf-diet "## 결과" S2·S3 채움 · roadmap 백로그 ③ 착수 표시 · decisions 항목(뒤집는 결정 둘 명시) | `docs/plans/home-isr.md` `docs/plans/perf-diet.md` `docs/roadmap.md` `docs/decisions.md` | 사용자 "최적화한 거 문서 정리도" |
| C2 | **세션·찜을 SSR에서 뺀다(A3 되돌림)**: `loadMapScreenData`에서 `getSession`·`getBookmarkedPlaceIds` 제거 → `MapScreenProps`의 `session`·`bookmarkedIds` 제거 → `SessionProvider`의 `initialSession` prop 제거(없으면 마운트 때 `getSession()` — 기존 경로) → `useMapScreen`의 초기 찜 인자 제거(`[]`로 시작, 세션이 오면 `getBookmarkedPlaceIds()` — **이미 있는 effect**, 진행 중 토글은 `withPendingBookmarks`가 병합). 테스트: map-screen.test의 `bookmarkedIds`·`session` 3곳, session.test "초기값이 있으면 미호출" 삭제 | `lib/map-screen-data.ts` `components/map-screen/map-screen.tsx` `components/map-screen/use-map-screen.ts` `components/auth/session-provider.tsx` + 테스트 2 | HTML이 사람과 무관해진다 = 캐시 가능. 페이지뷰당 세션 POST 1회가 돌아온다(A3 전과 같음). 부수효과: SSR `getClaims()` 토큰 회전이 쿠키에 못 써 세션이 폐기될 수 있던 경로(security-reviewer 09-25 백로그)가 **사라진다** |
| C3 | **세 페이지 ISR**: `connection()` 제거(page·generateMetadata 모두), `export const revalidate = 3600`. 홈의 `?mock=error`는 `process.env.NODE_ENV !== "production"`일 때만 `searchParams`를 await(await가 곧 동적 opt-in — production 빌드에선 죽은 가지). **동적 세그먼트는 `generateStaticParams`가 있어야 ISR이 된다**(없으면 revalidate를 적어도 ƒ로 남는다 — 첫 빌드 라우트 표 실측 2026-10-14, 플랜의 "없이 첫 요청 때 생성"은 틀렸다): `/place/[id]`·`/gu/[name]` 둘 다 빈 배열(빌드 때 안 굽고 첫 요청 때 생성, dynamicParams true). 구를 25개 빌드에 구워 `dynamicParams = false`로 두는 안은 **프리뷰에서 전부 404**였다 — 프리렌더 키는 디코딩된 `/gu/강남구`, 요청은 퍼센트 인코딩(OG 카드가 로마자 슬러그를 쓰는 것과 같은 문제). 또 `/place/[id]`의 404 경로가 부르던 `merge_target` RPC가 캐시 밖 no-store fetch라 정적 페이지에서 "static to dynamic" **500**이 났다 → `cachedUnlessBuilding`으로(없는 id는 던져서 항목 없음). 빌드 때 구운 `/`엔 데이터 태그가 없음을 R2 항목으로 확인(`_N_T_/…`뿐) → 목록을 바꾸는 쓰기는 `revalidatePath("/")`도 부른다(`expirePlaces`). `notFound()`·`permanentRedirect`도 캐시된다 | `app/(home)/page.tsx` `app/place/[id]/page.tsx` `app/gu/[name]/page.tsx` | 빌드 로그 라우트 표에서 `/`는 ○(Static, revalidate 1h), 나머지 둘은 ƒ가 아니라 ISR 표기 — PR에 붙인다 |
| C4 | **OpenNext 큐·가로채기**: `open-next.config.ts`에 `queue: doQueue`, `enableCacheInterception: true`(주석 "queue 없음·시간 기반 금지"를 "3600 보조, 온디맨드 주"로 정정). `wrangler.jsonc`에 `durable_objects.bindings` `NEXT_CACHE_DO_QUEUE`/`DOQueueHandler` + `migrations[{tag:"v1", new_sqlite_classes:["DOQueueHandler"]}]`, D1 주석 정정 | `open-next.config.ts` `wrangler.jsonc` | 큐 비용은 Paid 포함(재생성은 방문이 있을 때만 — 1시간 지나 첫 요청이 stale을 받고 뒤에서 1회). 로컬 workerd(miniflare)도 DO를 돈다 |
| C5 | **keepalive가 DB를 건드리게**: 홈이 캐시에서 나가면 하루 한 번의 `GET /`이 Supabase에 닿지 않아 **7일 뒤 프로젝트가 잠든다**(decisions 2026-09-10 #7). `app/api/keepalive/route.ts`(`dynamic = "force-dynamic"`, `anonClient()`로 `places_public` 1행, `Cache-Control: no-store`, 204) + keepalive.yml이 `/`(사이트 생존)와 이 라우트(DB 생존) 둘 다 부른다. 실방문자의 세션 POST도 DB를 읽지만 보장이 아니다 | `app/api/keepalive/route.ts`(신설) `.github/workflows/keepalive.yml` | 주석의 "홈은 요청 시 DB를 읽으므로"가 거짓이 된다 — 같은 커밋에 정정 |
| C6 | **스모크·runbook·RUM 스크립트**: smoke.sh의 "`/`는 no-store" 단언을 반대로(캐시 가능 헤더 + HTML에 `"session":` 없음) + `/` 2회 요청으로 히트 확인(헤더 이름은 프리뷰 발화 때 확정 — OpenNext가 `x-opennext-cache`를 내는지, 아니면 `NEXT_PRIVATE_DEBUG_CACHE`). runbook 3절: DO 바인딩·마이그레이션(되돌릴 땐 `deleted_classes`)·캐시 확인법·keepalive 라우트. CLAUDE.md "지금 단계" 한 줄. 코드 주석의 "요청 시 렌더" 문구 정정. `scripts/rum-probe.py`: 이번 GraphQL 쿼리(국가 `KR`, µs 단위, 레이트 리밋 재시도)를 리포에 — S2·S3를 "같은 방법"으로 다시 잰다 | `scripts/smoke.sh` `docs/runbook.md` `CLAUDE.md` `scripts/rum-probe.py`(신설) | 발화: CI check 잡의 스모크 |
| C7 | **지도 SDK·지오코더 preload를 head로**: ISR HTML은 스트리밍 없는 완성본이라 `NaverMapProvider`의 preload가 `<head>`로 가는지 프리뷰에서 확인 — 가면 변경 없음, 안 가면 지도 route group `(map)/layout.tsx`(서버 컴포넌트)로 옮긴다. 지오코더 `maps-geocoder.js`(26KB, 고정 URL `…/openapi/v3/maps-geocoder.js` — 네이버 로더는 submodules를 다 받은 뒤 boot하므로 첫 타일의 크리티컬 패스)를 `fetchPriority: "low"`로 preload 한 줄, `lib/naver-sdk.ts` 상수 + 테스트 | `components/map/naver-map-provider.tsx` `lib/naver-sdk.ts` + 테스트 (+ 레이아웃 조건부) | 09-25 실측: SDK 요청이 HTML 수신 완료 시점(500KB 뒤)에 시작, 지오코더가 타일 앞 RTT 하나 |
| C8 | **까주기 테스트 그림**: `PeelTest` 표지 렌더에서 문항 6장 `preload(url, { as: "image", fetchPriority: "low" })`(SSR이 head에 넣는다), 마지막 문항에서 유형 4장. `public/_headers`에 `/peel-test/*` immutable, 루트 `shrimp.webp`·`wordmark.webp`는 `max-age=86400`(이름이 고정이라 1년은 위험 — 시니어 통상 선택 "하루"). runbook "그림을 바꿀 땐 파일명을 바꾼다" | `components/peel-test/peel-test.tsx` `public/_headers` `docs/runbook.md` | 10-12 실측: 문항 그림은 클릭 뒤에야 요청(q1 +3.1s 내 망), 재방문 7장 전부 304 재검증. "preload했는데 안 씀" 콘솔 경고는 사용자에게 안 보인다(type-art.tsx 주석 참조) |

## 진행 (커밋별 · 프리뷰 workerd 발화 2026-10-14)

커밋: C1 문서 → C2 세션·찜 SSR 제거 → C3 ISR(+ C3b generateStaticParams, C3c 구·merge_target·경로 만료) → C4 DO 큐·가로채기 → C5 keepalive → C7 SDK·지오코더 preload → C8 테스트 그림 → C6 스모크·runbook·rum-probe·CLAUDE.md. typecheck·lint·vitest **621**(+2: 서브모듈 주소 1 · 테스트 그림 preload 1, −1: initialSession). 빌드 라우트 표: `/` ○ 1h · `/place/[id]` ● · `/gu/[name]` ●(둘 다 첫 요청 때 생성).

| 검증 | 결과 |
|---|---|
| ① 홈 두 번 받기 | 둘 다 `x-opennext-cache: HIT`(populateCache가 빌드 항목을 넣는다), 두 번째 **38~46ms**, `cache-control: s-maxage=3536, stale-while-revalidate=2592000`. HTML에 스트리밍 자리표시(`S:1`)·로딩 스켈레톤 없음 = 완성본 |
| ② 쓰기 직후 재생성 | 다녀왔어요 액션 완료(콜드 4.4s) 뒤 +2s: `/`·`/place/<id>` 둘 다 MISS로 재생성, checkCount 3 → 4, +10s HIT. 로컬 D1 `revalidations`에 `places`·`season`·`place:<id>`·`_N_T_/`·`_N_T_/index`. **첫 시도는 실패로 읽혔다** — 토스트가 낙관적 업데이트라 액션 완료 전에 읽은 것. 쓰기 뒤 검증은 액션 POST 응답을 기다린 뒤에 |
| ③ 시간 기반(DO 큐) | revalidate 60 일회용 빌드(커밋엔 3600): t0 HIT(`now` = 빌드 시각) → t65 **STALE**(낡은 걸 주고 큐 발화) → t77 HIT에 **새 `now`** — Durable Object 큐가 workerd에서 재생성했다. 메모리 큐·direct가 아니라 doQueue로 발화 확인 |
| ④ HTML에 세션·찜 없음 | `"session":`·`bookmarkedIds` 0건, smoke가 단언 |
| ⑤ head preload | SDK(`fetchPriority="low"`)·지오코더·preconnect가 `<head>`에 — ISR 완성본이라 레이아웃 이동 불필요(C7의 조건부 항목 안 함) |
| ⑥ `/test` | head에 image preload 8(워드마크·새우 + 문항 6) |
| ⑦ `_headers` | 배포 뒤 `curl -I`(workerd는 `_headers`를 안 본다) |
| ⑧ 404 캐시 | `/place/nope`·`/gu/nope`·없는 uuid 전부 404 + 두 번째 HIT = 404도 항목이 된다(받아들임). 없는 uuid는 첫 빌드에서 **500**("static to dynamic", merge_target 캐시 밖 fetch) → C3c로 404 |
| ⑨ 구 인코딩 경로 | `/gu/%EA%B0%95%EB%82%A8%EA%B5%AC` 첫 빌드(25구 프리렌더 + dynamicParams false) **404** → 빈 배열로 첫 요청 때 생성하니 200·HIT |
| keepalive | `GET /api/keepalive` 204, `cache-control: no-store` |
| smoke.sh | 전부 통과(홈 캐시 가능·세션 없음, 상세·404×2·구·sitemap·robots·og 3종) |

## 리뷰 반영 (2026-10-14, 브랜치 diff — 두 에이전트 병렬)

**security-reviewer**: High 0 · Med 0 · Low 3 · 정보 3. 캐시 HTML의 개인 값 0건(렌더 경로 전부 anon + unstable_cache), preload 주소 외부 입력 0건, 절대 규칙 위반 0건.

| 지적 | 처리 |
|---|---|
| Low 세션 응답 전(콜드 1~2초) 쓰기의 `knownUserId`가 null → 문이 대조를 건너뛴다(A3 이전 상태) | **고침**: `lib/data.ts`가 `undefined`(모름)·`null`(방문자)을 가르고, 모르면 첫 응답을 기다린 뒤 그 행위자로 보낸다(알면 동기 — "await 전에 잡는다" 유지). SessionProvider는 null을 알리지 않고 첫 읽기 실패면 방문자로 확정. 테스트 1 |
| Low `/api/keepalive` 무인증·무제한 | **고침**: 쓰기와 같은 엣지 레이트 리밋(IP당 60초 20회) → 429 |
| Low `expirePlace`가 목록과 무관한 쓰기(닉네임·리뷰 편집)에도 홈을 재생성 | **백로그**(범위 밖): 전부 쓰기 문 뒤라 DoS는 아니고 효율 문제 |
| 정보 404 항목에 `place:<id>` 태그가 붙는가 | **확인**: 로컬 R2 항목에 `places,place:<id>,season` 붙어 있음 → 숨김 해제가 만료한다 |
| 정보 `x-prerender-revalidate`/`__prerender_bypass`로 콜드 경로 강제 | 받아들임(비용 상한 = PR 이전) |
| 정보(PR 전부터) OAuth 콜백의 `updateTag`는 라우트 핸들러에서 **throw**(Next 16 E872) → 익명 리뷰 승계 로그인이 500 | **고침**: `expirePlaceFromRoute`(`revalidateTag(…, "max")` + `revalidatePath`). 테스트 3(cache-tags) |

**reviewer**: P1 0 · P2 1 · P3 5. ISR 렌더 경로의 동적 요인·StrictMode·merge_target 태그·keepalive·테스트 커버는 이상 없음.

| 지적 | 처리 |
|---|---|
| P2 `cachedMergeTarget`이 RPC `error`를 버려 일시 장애가 "없음" → 404가 캐시(공유 링크 사망) | **고침**: error면 throw(500, 캐시 안 됨). 테스트 2 |
| P3 찜 로드(세션 도착)와 토글 쓰기의 교차 — 토글 이전 스냅샷이 늦게 오면 방금 찜한 걸 지운다(노출이 매 페이지뷰로 늘었다) | **고침**: 끝난 쓰기 수를 세고, 로드 시작 뒤 쓰기가 끝났으면 결과를 버리고 다시 읽는다 |
| P3 첫 응답 전 `requireLogin`이 카카오 사용자에게도 로그인 시트 | **고침**: 첫 응답 약속(`ready`) 뒤 판정, 알고 나면 동기(히스토리 엔트리는 클릭과 같은 태스크). 테스트 2 |
| P3 "최대 1시간" 주석은 SWR과 안 맞는다 | **고침**: 주석·플랜·decisions를 "1시간 주기 SWR, 한산하면 더" |
| P3 PR 프리뷰의 `WORKER_SELF_REFERENCE`는 prod 버전 → 프리뷰에선 시간 기반 재생성을 믿지 말 것 | runbook 한 줄 |
| P3 `expirePlace` 성공 경로·`getMergedPlaceTarget` 테스트 0건 | 위 테스트 5 + actions 목에 `expirePlaces` |

반영 뒤 typecheck·lint·vitest **629**(+8).

**Codex PR #30**(2026-12-10): P1 1건 — 찜 줄 안에서 행위자를 기다려 앞 찜 뒤의 세션을 읽었다 → 줄에 서기 전에 약속을 만든다(사용자 "찜만 2줄"). 기존 줄 테스트는 마이크로태스크 두 틱을 세던 것을 `vi.waitFor`로. vitest **630**(+1).
재리뷰 P1 1건(#2) — "찜한 곳" 칩이 세션·찜 응답 전과 읽기 실패를 "아직 찜한 곳이 없어요"로 그렸다(시트 상태가 지도만 봤다, main은 찜이 SSR이라 없던 회귀). `SessionProvider`가 `sessionStatus`(loading·ready·error — 세션을 한 번도 못 받은 채 실패면 error)를 내고, 칩이 켜져 있으면 목록은 세션을 모를 땐 세션 상태, 알면 찜 상태를 따른다: 스켈레톤 / "찜한 곳을 불러오지 못했어요" + [다시 시도](세션부터 또는 찜만). 테스트 3(픽스 없이 3개 다 실패 확인). vitest **633**(+3). 같은 종류("모름을 없음으로") 3회째라 CLAUDE.md 컨벤션·AGENTS.md UI 계약에 승격.

## 배포 순서 — DO 클래스를 먼저 따로 (2026-12-10, 사용자 결정)

PR #30의 `preview` 잡이 실패했다: Cloudflare는 DO 클래스를 만드는 버전 업로드를 거부한다(10211 — `wrangler deploy`로만 적용). 또 적용된 뒤엔 그 이전 버전으로 **즉시 롤백이 막힌다**(Cloudflare 문서 Rollbacks: "lifecycle changes should be deployed independently of other code changes"). 이 둘을 한 배포에 묶으면 ISR이 prod에서 깨졌을 때 대시보드 롤백을 못 쓰고 revert + CI 배포를 기다려야 한다. 플랜 "위험"의 "DO 마이그레이션은 한 방향"이 이 결과까지는 못 봤다.

1. `chore/do-queue-migration`(main에서): `wrangler.jsonc`의 DO 바인딩·마이그레이션 `v1`만. 쓰는 코드 0 — OpenNext 워커 템플릿이 `DOQueueHandler`를 설정과 무관하게 export하므로 단독 배포가 된다. 그 PR의 `preview`도 같은 이유로 실패(예상).
2. 머지 → `deploy` 잡(`wrangler deploy`)이 마이그레이션 적용 → prod 200 확인. 이 버전이 #30의 롤백 지점. **완료(PR #31, 2026-12-10)**: 바인딩 목록에 `env.NEXT_CACHE_DO_QUEUE (DOQueueHandler)`, 버전 `956f1a0c-02ce-4c4b-b766-0b603ec07ae1`, `/`·상세·구·`/test` 200, keepalive 초록.
3. ~~main을 이 브랜치에 병합 → push → 프리뷰가 실제 Cloudflare에서 돈다~~ **안 된다**: 업로드는 됐지만(버전 `6e2e1d59`) DO가 있는 워커엔 Cloudflare가 버전 URL·별칭을 만들지 않는다(문서 Version URLs "Limitations", decisions 2026-12-10 정정). PR 프리뷰 대안은 후속 플랜.
4. #30 머지 → **prod에서** 확인: 홈 두 번 HIT · HTML에 세션 없음 · 404 · 구 인코딩 경로 · `_headers` · `/api/keepalive` · keepalive 1회 수동. 깨지면 2의 버전(`956f1a0c`)으로 즉시 롤백(`wrangler rollback`). **완료(PR #30 squash `f1bcda5`, 2026-12-11)**: prod 버전 `6ab98ded`, `/`·상세·구·`/test` 200, 캐시 헤더(`s-maxage`), HTML에 세션 없음, 콘솔 0건 — 롤백 안 함. 2026-12-15 재확인(curl): 홈 `x-opennext-cache: HIT` 연속, `/place/nope`·`/gu/nope` 404, `/gu/<인코딩 한글>` 200, `/api/keepalive` 204, `/peel-test/q1.webp` `immutable`, HTML에 `"session":`·`bookmarkedIds` 0건. keepalive 1회 수동 실행은 기록이 없다.

**중간 확인(2026-12-15, `scripts/rum-probe.py --after 2026-12-12 2026-12-14 --before 2026-09-29 2026-10-13`)** — 결론: 아직 판단 불가.
- 브라우저 쪽: 한국 페이지뷰 사흘 18건(전 2주 730건). 모바일 Web Vitals n=17은 대부분 LCP 0으로 빠졌고(p75 3.33s는 몇 건뿐), Navigation Timing은 n=3(첫 바이트 대기 p50 1.76s). LCP·첫 바이트 대기 모두 표본 부족.
- 워커 쪽: ICN CPU p50 640 → 49ms, 응답 p50 772 → 399ms. 다만 요청 구성이 다르다 — 전 구간은 ICN이 7%(미국 콜로 봇이 다수), 후 구간은 71%. 같은 종류 요청의 전후가 아니라 ISR 효과로 적지 않는다.
- README 설계 결정 2는 결과 수치 없이 냈다. "## 결과"는 2주 창을 채운 뒤 — 그때도 표본이 적으면 그렇게 적는다.

## 데이터 신선도 — 바뀌는 계약

- 홈·구·상세 HTML: 쓰기(제보·다녀왔어요·리뷰·숨김) 직후 `updateTag`(+ 홈은 `revalidatePath("/")`) → **다음 요청이 재생성**(데이터 캐시와 같은 태그 `places`·`place:<id>`·`season`). 그 밖은 **1시간 주기의 stale-while-revalidate**: 1시간이 지나면 다음 요청이 낡은 완성본을 받고 뒤에서 다시 만든다(`now` → "○일 전"·"이번 주"·`isNew` 경계·시즌 카운터). 하루 24건 트래픽에선 한산한 뒤 첫 방문자가 1시간보다 낡은 걸 볼 수 있다(reviewer P3 — "최대 1시간"은 틀린 약속이라 주석·문서를 고쳤다, 받아들임).
- **배포 직후**의 `/`: 빌드 때 구운 항목은 `cachedUnlessBuilding`이 캐시를 건너뛰어 데이터 태그가 안 붙는다 → 목록이 바뀌는 쓰기는 태그와 함께 경로도 만료한다(`expirePlaces`의 `revalidatePath("/")`, C3c — 프리뷰 검증 ②에서 `/`가 MISS로 재생성됨).
- 개인 상태(세션·찜·내 리뷰 `mine` 판정)는 마운트 뒤 POST — A3 이전과 같다. 프로필 아이콘의 "아직 모름" 구간이 돌아온다(워커 콜드면 1~2초). 상세의 `mine`은 세션 id로 클라이언트가 이미 판정한다.
- 찜(개인 데이터)은 HTML에 없고, `getPlaceDetail`은 anon 클라이언트로 캐시되므로 상세 HTML도 사람과 무관하다(확인 2026-10-14).

## 검증

- **프리뷰(workerd, `pnpm preview`)에서 발화** — 하네스 규칙: ① `/` 2회: 두 번째가 Next 서버를 안 거치는지(디버그 로그 또는 헤더) ② 다녀왔어요 1회 → 홈 재요청에 `checkCount` 반영(**updateTag가 ISR 엔트리를 만료시키는지 — 이 플랜의 가정 중 유일하게 미검증**) ③ 시간 기반: `revalidate`를 60으로 잠깐 낮춰 DO 큐 재생성이 도는지 확인 뒤 3600으로(커밋엔 3600만) ④ HTML에 `"session":`·`bookmarkedIds` 없음 ⑤ `<head>`에 SDK·지오코더 preload ⑥ `/test` head에 image preload 6개, 문항 클릭 뒤 이미지 요청 0 ⑦ `_headers`는 배포 뒤 `curl -I` ⑧ `/place/nope`·`/gu/nope`의 404가 캐시 항목을 만드는지(gu는 안 만들어야 한다) ⑨ `/gu/<퍼센트 인코딩 한글>`이 프리렌더 키와 맞아 200인지(smoke가 본다).
- CI: smoke(갱신)·perf-probe(TTFB 중앙값 ↓)·Lighthouse 코멘트.
- prod 배포 뒤: `scripts/perf-probe.sh` TTFB 5회(콜드 포함) · Playwright 390×702 타임라인(firstPaint·LCP·SDK 시작) · `curl -I /peel-test/q1.webp`. **2주 뒤 `scripts/rum-probe.py`로 같은 표** → "## 결과".
- 기대치(추정 — 확정은 RUM): 한국 모바일 첫 바이트 대기 p50 2.3s → 0.5s 아래, firstPaint p75 4.5 → ~1.5s, LCP p75 4.2 → 2.5s 안팎(타일 체인은 남는다).
- `pnpm typecheck && pnpm lint && pnpm test`, PR 템플릿, reviewer + security-reviewer(세션을 HTML에서 빼는 변경·새 라우트).

## 위험

- **updateTag ↔ ISR 엔트리**: Next 16 `updateTag`가 OpenNext D1 태그 캐시에서 페이지 엔트리까지 만료시키는지 미검증 → 검증 ②. 안 되면 `expirePlace`에 `revalidatePath` 3개(`/`, `/place/[id]` page, `/gu/[name]` page).
- **캐시 스터핑(커밋 보안 리뷰 2026-10-14, C3 직후)**: 동적 페이지였을 땐 임의 경로가 CPU만 먹었는데, ISR이면 `/place/<아무거나>`의 404 결과도 캐시 항목(R2 객체 + 콜로 Cache API)이 된다. 데이터 층은 이미 없는 id를 캐시에 안 남긴다(최종 보안 리뷰 #7). 대응: `/gu/[name]`는 `dynamicParams = false`로 목록 밖을 렌더·캐시 없이 404. `/place/[id]`는 uuid 공간이라 못 막는다 — 비용을 재면 요청 100만 건당 R2 Class A 쓰기 ~$4.5(무료 100만/월 뒤)로, 같은 요청이 동적 렌더였을 때의 CPU(~200ms × 100만 = $4)와 같은 급이라 **받아들인다**. 완화는 대시보드 레이트 리밋 규칙(무료 1개)·`saeu-cache` R2 lifecycle(N일 뒤 삭제) — 쓰기 수가 튀면 runbook 5절 월간 점검에서 집는다. 프리뷰 검증 ⑧: `/place/nope` 2회 뒤 로컬 R2에 항목이 생기는지 눈으로 본다(생기면 위 계산이 맞다).
- **조용한 동적 회귀**: `searchParams`·`cookies()`·`headers()`·`connection()` 중 하나라도 렌더 경로에 남으면 ISR이 풀려 지금으로 돌아간다 → 빌드 라우트 표 + smoke의 캐시 헤더 단언이 잡는다.
- 가로채기 경로는 Next 서버를 안 거치므로 서버 Sentry·instrumentation이 안 돈다 — 히트엔 보고할 게 없다. 미스·액션은 그대로.
- DO 마이그레이션은 한 방향: 되돌릴 땐 `deleted_classes` 마이그레이션(runbook).
- 로그인 콜백(`login=ok`)·다른 탭 로그인은 `refreshSession` 경로 그대로(A3 전과 같음).
- 폰트 `font-display: optional`은 **하지 않는다** — 조각 15개라 "제시간에 온 조각만" 규칙이면 한 화면에 두 폰트가 섞인다.

## 의존성 버전 (변경 없음)

next 16.3.3 · react 19.2.8 · @opennextjs/cloudflare 1.20.5 · wrangler 4.127.1. **새 패키지 0.**

## 범위 밖

서버 Sentry 교체(미스 경로의 콜드 스타트 — 가로채기 뒤 미스 비율을 보고) · 마커 최소형 페이로드(2,000곳 조건 그대로) · `/test/[type]` 결과 페이지 ISR(같은 패턴, 트래픽 적어 보류) · Vercel 이전(이 플랜이 안 먹히면 그때) · **만료 범위 축소**(닉네임·리뷰 편집은 `place:<id>`만, `expirePlaces`는 목록 열이 바뀌는 쓰기로 — security-reviewer Low 3, 효율 문제라 쓰기 트래픽이 생기면).

## 모름 구간 정리 — 한 건씩이 아니라 타입으로 (2026-12-10, 사용자 결정 "수정해")

Codex 재리뷰마다 "모름을 없음으로"가 하나씩 나왔다(#2 찜 칩 → #3 늦은 세션 실패가 행위자를 방문자로 · #4 하트가 모름을 "찜 안 함"으로). 원인은 하나 — 세션 `null`이 모름, 찜 `[]`가 안 읽음을 겸해서 쓰는 곳마다 없음으로 읽힌다.

1. **C-a (Codex #3)**: `lib/data.ts`에 `rememberSessionFailure()` — 세션을 모르는 채 최신 읽기가 실패하면 기다리던 쓰기를 **오류로 실패**시킨다(방문자 확정 금지). 실패 신호는 `settleSession`이 순번·모름일 때만.
2. **C-b 타입**: 세션 컨텍스트의 `session: Session | null`(null=모름) + `sessionStatus`를 `sessionState: loading | error | ready(session)` 하나로 — 쓰는 곳이 전부 컴파일 에러로 드러난다. 찜은 화면에 `string[] | null`(null=모름)로 내보내 하트가 모르면 **비활성**(흐린 회색·눌리지 않음), `toggleBookmark`도 모르면 무시. 상세의 "내 리뷰" 판정은 세션을 알 때만. 모름 구간 화면 테스트(세션 응답을 붙잡은 채 홈·상세에 "없음" 표기 0).
3. **C-c**: CLAUDE.md 규칙에 "모름을 담는 값은 타입으로 드러낸다(`null`·`[]` 겸용 금지)" · decisions · 이 절 결과. 그 뒤 reviewer 1회 → Codex 1회.

결과: C-a `ce619f9` · C-b `5b5fe4c` — 타입을 바꾸자 컴파일러가 쓰는 곳 6개(activity-panel·admin-screen·map-screen·use-map-screen·use-place-detail·테스트 소비자)를 냈다. 기존 테스트 8개가 깨졌는데 6개는 의도한 동작 변화(하트·[리뷰 남기기]는 알 때까지 비활성, 첫 읽기 실패는 loading이 아니라 error), 2개는 그 실패가 소비하지 못한 `mockImplementationOnce`가 다음 테스트로 새어 난 15초 타임아웃(연쇄). vitest **637**(+4: 실패 신호 2·순번 가드 1·모름 구간 1).

### reviewer 점검(2026-12-11) — 실패 뒤 빠져나갈 길

reviewer 1회가 이 PR이 만든 지점 5·원래 있던 지점 4를 냈다(사용자 승인: 1~4 고침, 5~9 백로그, 다음 Codex 1회에서 P1만 이 PR에서). 1~3은 뿌리가 하나 — 세션 "에러"가 막다른 길이었다. 고친 것(`88374ff`):

1. **게이트**: 모르면 판정하지 않는다 — 읽는 중이면 그 읽기(그 사이 새 요청이 시작되면 그 끝)를 기다리고, 실패한 뒤면 다시 읽는다. 그래도 모르면 시트가 아니라 `SESSION_UNKNOWN_MESSAGE`로 거부하고 호출자(내 활동·리뷰 쓰기)가 토스트. 알면 지금처럼 동기.
2. **하트**: `BookmarksState`(loading·error·ready) — 모름은 비활성, 못 읽음은 흐린 채 "찜 다시 불러오기"(누르면 세션부터 다시 읽고, 또 실패하면 토스트; 찜은 뒤집지 않는다). [리뷰 남기기]는 못 읽음이면 누를 수 있다(게이트가 다시 읽는다).
3. **쓰기 쪽 실패 표식**: 세션 요청을 시작할 때마다 `forgetSessionFailure()` — 재읽기 중 쓰기는 바로 실패하지 않고 응답을 기다린다.
4. **내 활동**: 게이트를 기다린 뒤 탭 때의 상세와 지금 상세를 대조, 다르면 버린다.

테스트 +4(게이트 재읽기 통과·재실패 거부, 재읽기 중 쓰기 대기, 하트 재시도, 내 활동 화면 대조) — 다섯 군데 모두 고친 줄을 되돌리면 해당 테스트가 실패함을 확인. vitest **641**.
남긴 것(decisions 2026-12-11 백로그): 5 찜 칩 켠 채 로딩·에러일 때 마커 0개, 6 서버 `readSession`이 `getClaims` 실패를 방문자로, 7 찜 읽기가 같은 실패를 `[]`로, 8 로그아웃·탈퇴 뒤 이전 사용자 하트가 남음, 9 리뷰 목록을 못 읽으면 이미 쓴 사람에게 [리뷰 남기기](서버가 막음).
