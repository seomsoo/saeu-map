/**
 * 캐시 태그 (decisions 2026-09-01 비용 방어: 온디맨드가 주, 시간 기반 1시간은 보조 — 2026-10-14 ISR)
 *  places  — 핀 목록 전체(가게가 생기거나 공개 열이 바뀌면)
 *  place:<id> — 그 가게의 상세(확인·리뷰·사진·수정·닉네임)
 *  season  — 시즌 카운터(확인·제보)
 * 홈 `/`은 빌드 때 구워져 데이터 태그가 없다(`cachedUnlessBuilding`이 빌드에선 캐시를 건너뛰므로 — 프리뷰 R2 항목 실측 2026-10-14:
 * `_N_T_/…` 경로 태그뿐). 그래서 목록이 바뀌는 쓰기는 태그와 함께 **경로**도 만료한다(`revalidatePath("/")`). 상세·구는 첫 요청 때 만들어져 태그가 붙는다.
 * "use server" 파일은 async 함수만 내보낼 수 있어 상수·동기 헬퍼는 여기 산다(액션·auth 콜백이 같이 쓴다).
 */
import "server-only";
import { revalidatePath, revalidateTag, updateTag } from "next/cache";

export const TAG_PLACES = "places";
export const TAG_SEASON = "season";
export const placeTag = (id: string): string => `place:${id}`;

/** 목록이 바뀌는 쓰기 뒤(제보) — 목록·시즌 카운터 + 홈 경로 */
export function expirePlaces(): void {
  updateTag(TAG_PLACES);
  updateTag(TAG_SEASON);
  revalidatePath("/");
}

/** 한 가게에 닿는 쓰기 뒤 — 목록·상세·시즌 카운터를 함께 만료한다 */
export function expirePlace(id: string): void {
  expirePlaces();
  updateTag(placeTag(id));
}

/**
 * 라우트 핸들러(OAuth 콜백)용 — `updateTag`는 서버 액션 밖에서 **throw**한다(Next 16 E872). 콜백에서 쓰면 익명 리뷰 승계가 있는 로그인이
 * 500이었다(security-reviewer·reviewer 2026-10-14, 이 PR 전부터). `revalidateTag(…, "max")`는 stale-while-revalidate(다음 요청은 낡은 값, 그 뒤 재생성) —
 * 승계된 리뷰가 한 요청 늦게 보이는 건 받아들인다.
 */
export function expirePlaceFromRoute(id: string): void {
  revalidateTag(TAG_PLACES, "max");
  revalidateTag(placeTag(id), "max");
  revalidateTag(TAG_SEASON, "max");
  revalidatePath("/");
}
