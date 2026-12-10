import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";
import { withRegionalCache } from "@opennextjs/cloudflare/overrides/incremental-cache/regional-cache";
import doQueue from "@opennextjs/cloudflare/overrides/queue/do-queue";
import d1NextTagCache from "@opennextjs/cloudflare/overrides/tag-cache/d1-next-tag-cache";

/**
 * Phase 6 캐시 (decisions 2026-09-10 · 2026-09-01 비용 방어 정책) + ISR (decisions 2026-10-14, plan home-isr C4):
 *  - incremental cache = R2(`saeu-cache`) + regional cache(Cache API, 최대 30분) — 프리렌더(OG 카드 75장)·`unstable_cache`(핀 목록·상세·시즌 카운터)·
 *    **ISR 페이지 HTML**(홈·상세·구, revalidate 3600)이 여기 산다. regional cache는 R2 읽기(사진 버킷과 계정 합산 월 1,000만)를 아끼고,
 *    히트 때도 D1 태그 캐시를 본다(`bypassTagCacheOnCacheHit` 기본 false) — 쓰기의 updateTag 뒤 다음 요청이 다시 만든다.
 *  - tag cache = D1(`saeu-tags`) — 쓰기 액션의 `updateTag`가 태그를 stale로 찍고 다음 요청이 다시 만든다.
 *  - queue = Durable Object(doQueue, wrangler.jsonc `NEXT_CACHE_DO_QUEUE`): **시간 기반 재검증(1시간)에 필요하다** — 온디맨드만이면
 *    쓰기가 드물 때 `now`가 며칠 낡는다. 분 단위 `revalidate`는 여전히 금지(2026-09-01) — 3600은 보조, 온디맨드가 주.
 *  - enableCacheInterception: 캐시된 ISR/SSG 응답을 NextServer 없이 낸다. 생성된 worker.js가 Next 서버(17MB handler.mjs)를 동적 import하므로
 *    히트는 그 로드(콜드 스타트 600~900ms의 주범, decisions 2026-09-18)를 건너뛴다. PPR과 비호환(안 쓴다). 미스·서버 액션은 그대로 Next를 탄다.
 * `populateCache`(preview/upload/deploy가 부른다, CI는 `populateCache local`)가 빌드 결과를 R2에 넣고 D1 표를 만든다.
 */
export default defineCloudflareConfig({
  incrementalCache: withRegionalCache(r2IncrementalCache, { mode: "long-lived" }),
  tagCache: d1NextTagCache,
  queue: doQueue,
  enableCacheInterception: true,
});
