import type { Metadata } from "next";
import MapScreen from "@/components/map-screen/map-screen";
import { JsonLd } from "@/components/seo/json-ld";
import { env } from "@/lib/env";
import { loadMapScreenData } from "@/lib/map-screen-data";
import { homeMeta, siteJsonLd, siteUrl } from "@/lib/seo";

/** 제목·설명은 레이아웃 기본. canonical·og:url·루트 카드만 여기서(lib/seo.ts homeMeta) */
export const metadata: Metadata = homeMeta();

/**
 * ISR(plan home-isr C3, decisions 2026-10-14): 캐시된 완성본을 내보내고, 쓰기의 `updateTag` 직후 또는 한 시간이 지나면 다시 만든다.
 * `now`는 그 재생성 시각 — 1시간이 지나면 **다음 요청이 낡은 완성본을 받고** 뒤에서 다시 만든다(stale-while-revalidate)라
 * "○일 전"·"이번 주"는 보통 1시간, 한산하면 그 첫 방문자에겐 더 낡을 수 있다(사용자 허용 — plan 신선도 계약, reviewer 2026-10-14 P3). 쿠키·헤더·searchParams를 읽으면 동적으로 돌아가
 * 캐시가 조용히 풀린다 — 세션·찜은 클라이언트가 마운트 뒤 읽는다(lib/map-screen-data).
 */
export const revalidate = 3600;

interface HomePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  // dev 전용: 라우트 에러 상태(app/error.tsx) 확인용 — ?mock=error. production에선 searchParams를 건드리지 않는다 —
  // await하는 순간 페이지가 동적이 돼 캐시가 풀린다(빌드 라우트 표에서 `/`가 ○(revalidate)인지로 확인)
  if (process.env.NODE_ENV !== "production") {
    const params = await searchParams;
    if (params["mock"] === "error") throw new Error("mock error (dev only)");
  }
  const now = new Date().toISOString();

  const data = await loadMapScreenData(now);
  return (
    <>
      <JsonLd data={siteJsonLd(siteUrl(env.SITE_URL))} />
      <MapScreen now={now} {...data} />
    </>
  );
}
