import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import MapScreen from "@/components/map-screen/map-screen";
import { JsonLd } from "@/components/seo/json-ld";
import { getMergedPlaceTarget, getPlaceDetail } from "@/lib/data";
import { env } from "@/lib/env";
import { loadMapScreenData } from "@/lib/map-screen-data";
import { placeJsonLd, placeMeta, siteUrl } from "@/lib/seo";

interface PlacePageProps {
  // Next 16: params는 Promise. 생성형 PageProps 헬퍼는 .next/ 산출물이라 CI typecheck(빌드 전)에서 못 쓴다.
  params: Promise<{ id: string }>;
}

/**
 * ISR(plan home-isr C3, decisions 2026-10-14): 캐시된 완성본을 내보내고, 쓰기의 `updateTag` 직후 또는 한 시간이 지나면 다시 만든다.
 * `now`는 그 재생성 시각 — 1시간이 지나면 **다음 요청이 낡은 완성본을 받고** 뒤에서 다시 만든다(stale-while-revalidate)라
 * "○일 전"·"이번 주"는 보통 1시간, 한산하면 그 첫 방문자에겐 더 낡을 수 있다(사용자 허용 — plan 신선도 계약, reviewer 2026-10-14 P3). 쿠키·헤더·searchParams를 읽으면 동적으로 돌아가
 * 캐시가 조용히 풀린다 — 세션·찜은 클라이언트가 마운트 뒤 읽는다(lib/map-screen-data).
 */
export const revalidate = 3600;

/**
 * 동적 세그먼트는 generateStaticParams가 **있어야** ISR이 된다 — 없으면 revalidate를 적어도 ƒ(요청마다 렌더)로 남는다(빌드 라우트 표 실측 2026-10-14).
 * 빈 배열 = 빌드 때 아무것도 굽지 않고(가게 수백 곳 프리렌더·빌드 시각 태그 공백을 피한다) 첫 요청 때 만들어 캐시한다(dynamicParams 기본 true).
 * 없는 id의 404·합쳐진 가게의 리다이렉트도 캐시된다 — 임의 uuid 스캔이 항목을 만드는 비용은 동적 렌더 CPU와 같은 급이라 받아들인다(plan home-isr 위험).
 */
export function generateStaticParams(): { id: string }[] {
  return [];
}

/**
 * 상세, 또는 합쳐진 옛 주소면 새 가게로 **영구 리다이렉트**(spec 4.3 엣지 — 공유된 링크가 죽지 않는다). 둘 다 아니면 undefined = 404.
 * generateMetadata와 페이지가 같은 id를 물으므로 요청 안에서 한 번만(React cache — 데이터 계층도 같은 방식으로 원본을 묶는다).
 */
const detailOrRedirect = cache(async (id: string, now: string) => {
  const detail = await getPlaceDetail(id, now);
  if (detail) return detail;
  const target = await getMergedPlaceTarget(id);
  if (target !== null) permanentRedirect(`/place/${target}`);
  return undefined;
});

export async function generateMetadata({ params }: PlacePageProps): Promise<Metadata> {
  const now = new Date().toISOString();
  const { id } = await params;
  const detail = await detailOrRedirect(id, now);
  if (!detail) return { title: "가게를 찾을 수 없어요", robots: { index: false } };
  return placeMeta(detail.place, now);
}

/**
 * /place/[id] — 같은 지도 화면을 해당 가게가 열린 상태로 렌더 (공유 링크 → 핀 열림, CLAUDE.md UI 완성 기준).
 * SSR 메타·OG는 generateMetadata(카드는 `/og/place/[id]` 라우트, 배포 뒤 생긴 핀은 루트 카드). **없는 id는 진짜 404** — 이 세그먼트엔 loading.tsx(Suspense)가 없어
 * notFound()가 스트리밍 전에 던져진다(홈의 로딩 스켈레톤은 route group `(home)`에 있다 — decisions 2026-09-07).
 */
export default async function PlacePage({ params }: PlacePageProps) {
  const now = new Date().toISOString();
  const { id } = await params;

  // 상세와 지도 화면 데이터를 같이 기다린다 — 직렬이면 캐시 왕복 한 단이 TTFB에 그대로 붙었다(plan perf-diet A4).
  // 없는 id의 notFound()는 둘 다 온 뒤(리다이렉트 throw는 그대로 전파된다).
  const [detail, data] = await Promise.all([detailOrRedirect(id, now), loadMapScreenData(now)]);
  if (!detail) notFound();

  return (
    <>
      <JsonLd data={placeJsonLd(detail.place, siteUrl(env.SITE_URL), now)} />
      <MapScreen now={now} {...data} initialPlaceId={detail.place.id} initialDetail={detail} />
    </>
  );
}
