import { beforeEach, describe, expect, it, vi } from "vitest";

/** 홈은 빌드 때 구워져 데이터 태그가 없다(plan home-isr) — 쓰기가 태그와 경로를 둘 다 만료하는지, 라우트용이 updateTag를 피하는지 */
const cache = vi.hoisted(() => ({
  updateTag: vi.fn<(tag: string) => void>(),
  revalidatePath: vi.fn<(path: string) => void>(),
  revalidateTag: vi.fn<(tag: string, profile: string) => void>(),
}));
vi.mock("next/cache", () => cache);

import { expirePlace, expirePlaceFromRoute, expirePlaces } from "../cache-tags";

beforeEach(() => {
  cache.updateTag.mockClear();
  cache.revalidatePath.mockClear();
  cache.revalidateTag.mockClear();
});

describe("캐시 만료", () => {
  it("목록이 바뀌는 쓰기는 태그와 함께 홈 경로를 만료한다", () => {
    expirePlaces();
    expect(cache.updateTag.mock.calls.map((c) => c[0])).toEqual(["places", "season"]);
    expect(cache.revalidatePath).toHaveBeenCalledWith("/");
  });

  it("한 가게의 쓰기는 그 가게 태그까지", () => {
    expirePlace("p1");
    expect(cache.updateTag.mock.calls.map((c) => c[0])).toEqual(["places", "season", "place:p1"]);
    expect(cache.revalidatePath).toHaveBeenCalledWith("/");
  });

  it("라우트 핸들러용은 updateTag를 부르지 않는다(서버 액션 밖에서 throw — Next 16 E872) — revalidateTag(max)", () => {
    expirePlaceFromRoute("p1");
    expect(cache.updateTag).not.toHaveBeenCalled();
    expect(cache.revalidateTag.mock.calls).toEqual([
      ["places", "max"],
      ["place:p1", "max"],
      ["season", "max"],
    ]);
    expect(cache.revalidatePath).toHaveBeenCalledWith("/");
  });
});
