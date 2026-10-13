import type { Metadata } from "next";
import { notFound } from "next/navigation";
import MapScreen from "@/components/map-screen/map-screen";
import { JsonLd } from "@/components/seo/json-ld";
import { getGuCenter, getPlaces } from "@/lib/data";
import { env } from "@/lib/env";
import { SEOUL_CENTER } from "@/lib/geo";
import { SEOUL_GU, isSeoulGu } from "@/lib/gu";
import { loadMapScreenData } from "@/lib/map-screen-data";
import { guJsonLd, guMeta, siteUrl } from "@/lib/seo";

interface GuPageProps {
  params: Promise<{ name: string }>;
}

/**
 * ISR(plan home-isr C3, decisions 2026-10-14): 캐시된 완성본을 내보내고, 쓰기의 `updateTag` 직후 또는 한 시간이 지나면 다시 만든다.
 * `now`는 그 재생성 시각이라 "○일 전"·"이번 주"가 최대 1시간 낡는다(사용자 허용). 쿠키·헤더·searchParams를 읽으면 동적으로 돌아가
 * 캐시가 조용히 풀린다 — 세션·찜은 클라이언트가 마운트 뒤 읽는다(lib/map-screen-data).
 */
export const revalidate = 3600;

/**
 * 25구는 빌드 때 굽고(generateStaticParams — 없으면 ISR이 아니라 ƒ로 남는다, 빌드 라우트 표 실측 2026-10-14) 한 시간마다 다시 만든다.
 * 목록 밖(비서울·오타)은 `dynamicParams = false`라 렌더도 캐시 항목도 없이 404 — 임의 경로가 캐시를 불리지 못한다(보안 리뷰 2026-10-14).
 * 퍼센트 인코딩된 한글 경로가 프리렌더 키와 맞는지는 workerd 스모크(`/gu/<인코딩>`)가 확인한다 — OG 카드는 이 문제로 로마자 슬러그를 쓴다(decisions 2026-09-07).
 */
export const dynamicParams = false;
export function generateStaticParams(): { name: string }[] {
  return SEOUL_GU.map((name) => ({ name }));
}

/** URL 세그먼트(퍼센트 인코딩된 한글) → 서울 25구 이름. 그 밖(비서울·오타·깨진 인코딩)은 null → 404 */
function decodeGu(raw: string): string | null {
  try {
    const name = decodeURIComponent(raw);
    return isSeoulGu(name) ? name : null;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: GuPageProps): Promise<Metadata> {
  const { name } = await params;
  const gu = decodeGu(name);
  if (!gu) return { title: "찾을 수 없는 지역이에요", robots: { index: false } };
  const now = new Date().toISOString();
  return guMeta(gu, await getPlaces({ gu }, now));
}

/**
 * /gu/[name] — 서울 25구 SSR 페이지(spec 4.6). 별도 화면이 아니라 같은 지도 화면을 그 구에 맞춰 연다:
 * 지도는 그 구 가게로 fitBounds(0곳이면 구 중심), 목록은 서버가 그 구 가게를 미리 채운다(크롤러가 상호를 읽는다).
 * 지도가 첫 idle을 보고하면 뷰포트 기준으로 자연히 전환된다. 서울 밖은 404 (decisions 2026-09-07).
 */
export default async function GuPage({ params }: GuPageProps) {
  const { name } = await params;
  const gu = decodeGu(name);
  if (!gu) notFound();
  const now = new Date().toISOString();
  const [data, center] = await Promise.all([loadMapScreenData(now), getGuCenter(gu)]);
  return (
    <>
      {/* 빵부스러기 + 이 구의 가게 목록(ItemList). 전체 목록에서 구로 거른다 — generateMetadata의 getPlaces({ gu })와 같은 집합 */}
      <JsonLd data={guJsonLd(gu, data.places.filter((place) => place.gu === gu), siteUrl(env.SITE_URL))} />
      <MapScreen now={now} {...data} initialGu={{ name: gu, center: center ?? SEOUL_CENTER }} />
    </>
  );
}
