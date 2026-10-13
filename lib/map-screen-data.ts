import { getEventCard, getPlaces, getSeasonStats } from "./data";
import type { EventCard, PlaceSummary, SeasonStats } from "./types";

export interface MapScreenData {
  /** 목록 요약 — 상세 전용 필드는 없다(plan perf-diet B1). 상세는 `getPlaceDetail` */
  places: PlaceSummary[];
  stats: SeasonStats;
  eventCard: EventCard | null;
}

/**
 * 지도 화면 서버 로더 — `/`·`/place/[id]`·`/gu/[name]`이 같은 데이터를 쓴다 (app→app import는 boundaries가 막으므로 lib에).
 * **사람과 무관한 공개 데이터만**: 세션·찜은 마운트 뒤 클라이언트가 읽는다(SessionProvider·useMapScreen). 여기서 쿠키를 읽는 순간
 * 페이지가 동적이 되고 HTML을 캐시할 수 없다 — perf-diet A3(세션 SSR)를 되돌린 이유(plan home-isr C2, decisions 2026-10-14).
 */
export async function loadMapScreenData(now: string): Promise<MapScreenData> {
  const [places, stats, eventCard] = await Promise.all([getPlaces({}, now), getSeasonStats(now), getEventCard(now)]);
  return { places, stats, eventCard };
}
