import "server-only";
import { anonClient } from "./supabase";

/**
 * Supabase 휴면 방지용 최소 읽기 — 무료 프로젝트는 7일간 요청이 없으면 잠든다(decisions 2026-09-10 #7).
 * 홈·상세·구가 캐시에서 나가면서(plan home-isr) 하루 한 번의 `GET /`이 DB에 닿지 않게 됐다 — 공개 뷰 1행이면 활동으로 충분하다.
 */
export async function pingDatabase(): Promise<boolean> {
  const { error } = await anonClient().from("places_public").select("id").limit(1);
  return !error;
}
