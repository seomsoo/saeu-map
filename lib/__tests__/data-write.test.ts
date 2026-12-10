import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 쓰기 래퍼의 두 약속(Codex PR #16 #1·#3): 행위자는 Turnstile을 기다리기 전에 잡고, 찜 쓰기는 한 줄로 보낸다.
 * 액션·Turnstile은 목 — 실제 문(openWriteGate)의 대조는 pgTAP가 아니라 서버 세션이라 여기서는 "무엇을 보냈나"만 본다.
 */
const actions = vi.hoisted(() => ({
  checkIn: vi.fn(),
  setBookmark: vi.fn(),
  submitReport: vi.fn(),
  addPlacePhotos: vi.fn(),
}));
const turnstile = vi.hoisted(() => ({ turnstileToken: vi.fn<() => Promise<string>>(), warmTurnstile: vi.fn() }));
// 줄이기는 브라우저 캔버스 몫 — 여기선 원본 그대로(검사 경로만 본다)
vi.mock("../image-shrink", () => ({ shrinkImage: (f: File) => Promise.resolve(f) }));
vi.mock("../server/actions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../server/actions")>()),
  ...actions,
}));
vi.mock("../turnstile-client", () => turnstile);

import { checkIn, rememberSession, rememberSessionFailure, setBookmark, submitReport } from "../data";
import { UPLOAD_TOO_LARGE_MESSAGE } from "../limits";

const ok = <T,>(value: T) => ({ ok: true as const, value });
const session = (userId: string | null) => ({ userId, provider: "anonymous" as const, nickname: null });

beforeEach(() => {
  actions.checkIn.mockReset();
  actions.setBookmark.mockReset();
  actions.submitReport.mockReset();
  actions.addPlacePhotos.mockReset();
  turnstile.turnstileToken.mockReset();
  rememberSession(null);
});

describe("행위자는 await 전에 잡는다", () => {
  it("토큰을 기다리는 사이 세션이 바뀌어도 처음 잡은 사용자로 보낸다", async () => {
    let releaseToken!: (token: string) => void;
    turnstile.turnstileToken.mockReturnValue(new Promise<string>((resolve) => (releaseToken = resolve)));
    actions.checkIn.mockResolvedValue(ok({ id: "p1" }));
    rememberSession(session("user-a"));
    const pending = checkIn("p1", "2026-09-18T00:00:00Z");
    rememberSession(session("user-b")); // 다른 탭의 로그인이 그 사이 끝났다
    releaseToken("tok");
    await pending;
    expect(actions.checkIn).toHaveBeenCalledWith("p1", "tok", "2026-09-18T00:00:00Z", "user-a");
  });

  it("세션을 모르면 null — 서버는 대조하지 않는다", async () => {
    turnstile.turnstileToken.mockResolvedValue("tok");
    actions.checkIn.mockResolvedValue(ok({ id: "p1" }));
    await checkIn("p1", "2026-09-18T00:00:00Z");
    expect(actions.checkIn).toHaveBeenLastCalledWith("p1", "tok", "2026-09-18T00:00:00Z", null);
  });
});

describe("첫 세션 응답 전의 쓰기 — 세션이 HTML에 없다 (plan home-isr, security-reviewer 2026-10-14)", () => {
  it("응답을 기다렸다가 그 행위자로 보낸다", async () => {
    vi.resetModules(); // 모듈 상태(knownUserId)를 "모름"으로 — 위 beforeEach의 rememberSession(null)은 옛 인스턴스에만
    const fresh = await import("../data");
    turnstile.turnstileToken.mockResolvedValue("tok");
    actions.checkIn.mockResolvedValue(ok({ id: "p1" }));
    const pending = fresh.checkIn("p1", "2026-10-14T00:00:00Z");
    await Promise.resolve();
    await Promise.resolve();
    expect(actions.checkIn).not.toHaveBeenCalled();
    fresh.rememberSession(session("user-a"));
    await pending;
    expect(actions.checkIn).toHaveBeenLastCalledWith("p1", "tok", "2026-10-14T00:00:00Z", "user-a");
  });

  it("줄 선 찜도 누른 순간의 약속으로 — 첫 찜이 서버에 가 있는 사이 계정이 바뀌어도 두 번째는 첫 행위자로 (Codex PR #30 #1)", async () => {
    vi.resetModules();
    const fresh = await import("../data");
    turnstile.turnstileToken.mockResolvedValue("tok");
    let finishFirst!: () => void;
    actions.setBookmark
      .mockReturnValueOnce(new Promise((resolve) => (finishFirst = () => { resolve(ok(["p1"])); })))
      .mockResolvedValueOnce(ok(["p1", "p2"]));
    const first = fresh.setBookmark("p1", true);
    const second = fresh.setBookmark("p2", true);
    fresh.rememberSession(session("user-a"));
    await vi.waitFor(() => { expect(actions.setBookmark).toHaveBeenCalledTimes(1); });
    fresh.rememberSession(session("user-b")); // 로그아웃·계정 전환
    finishFirst();
    await first;
    await second;
    expect(actions.setBookmark).toHaveBeenNthCalledWith(1, "p1", true, "tok", "user-a");
    expect(actions.setBookmark).toHaveBeenNthCalledWith(2, "p2", true, "tok", "user-a");
  });
});

describe("세션 읽기 실패는 방문자가 아니다 (Codex PR #30 #3)", () => {
  it("모르는 채 실패하면 기다리던 쓰기는 대조 없이 나가지 않고 실패하고, 다시 읽어 알면 그 행위자로 보낸다", async () => {
    vi.resetModules();
    const fresh = await import("../data");
    turnstile.turnstileToken.mockResolvedValue("tok");
    actions.checkIn.mockResolvedValue(ok({ id: "p1" }));
    const waiting = fresh.checkIn("p1", "2026-12-10T00:00:00Z");
    const bookmark = fresh.setBookmark("p1", true);
    fresh.rememberSessionFailure();
    await expect(waiting).rejects.toThrow(fresh.SESSION_UNKNOWN_MESSAGE);
    await expect(bookmark).rejects.toThrow(fresh.SESSION_UNKNOWN_MESSAGE);
    await expect(fresh.checkIn("p1", "2026-12-10T00:00:00Z")).rejects.toThrow(fresh.SESSION_UNKNOWN_MESSAGE);
    expect(actions.checkIn).not.toHaveBeenCalled();
    expect(actions.setBookmark).not.toHaveBeenCalled();
    fresh.rememberSession(session("user-a")); // 다시 읽기가 성공했다
    await fresh.checkIn("p1", "2026-12-10T00:00:00Z");
    expect(actions.checkIn).toHaveBeenLastCalledWith("p1", "tok", "2026-12-10T00:00:00Z", "user-a");
  });

  it("다시 읽기 시작하면(forgetSessionFailure) 쓰기는 바로 실패하지 않고 그 응답을 기다린다 (reviewer 2026-12-11 #3)", async () => {
    vi.resetModules();
    const fresh = await import("../data");
    turnstile.turnstileToken.mockResolvedValue("tok");
    actions.checkIn.mockResolvedValue(ok({ id: "p1" }));
    fresh.rememberSessionFailure();
    fresh.forgetSessionFailure(); // [다시 시도] — 화면은 로딩
    const waiting = fresh.checkIn("p1", "2026-12-10T00:00:00Z");
    await Promise.resolve();
    expect(actions.checkIn).not.toHaveBeenCalled();
    fresh.rememberSession(session("user-a"));
    await waiting;
    expect(actions.checkIn).toHaveBeenLastCalledWith("p1", "tok", "2026-12-10T00:00:00Z", "user-a");
  });

  it("이미 아는 세션은 늦게 온 읽기 실패가 지우지 않는다", async () => {
    turnstile.turnstileToken.mockResolvedValue("tok");
    actions.checkIn.mockResolvedValue(ok({ id: "p1" }));
    rememberSession(session("user-a"));
    rememberSessionFailure(); // 옛 요청의 늦은 실패
    await checkIn("p1", "2026-12-10T00:00:00Z");
    expect(actions.checkIn).toHaveBeenLastCalledWith("p1", "tok", "2026-12-10T00:00:00Z", "user-a");
  });
});

describe("찜 쓰기는 한 줄로", () => {
  it("앞 요청이 끝나기 전에는 다음 요청을 보내지 않고, 앞이 실패해도 줄은 이어진다", async () => {
    turnstile.turnstileToken.mockResolvedValue("tok");
    let finishFirst!: () => void;
    actions.setBookmark
      .mockReturnValueOnce(
        new Promise((_, reject) => {
          finishFirst = () => {
            reject(new Error("boom"));
          };
        }),
      )
      .mockResolvedValueOnce(ok(["p1"]));
    const first = setBookmark("p1", true);
    const second = setBookmark("p1", false);
    await vi.waitFor(() => { expect(actions.setBookmark).toHaveBeenCalled(); }); // 틱 수를 세지 않는다 — 첫 요청이 나간 뒤에 본다
    expect(actions.setBookmark).toHaveBeenCalledTimes(1);
    finishFirst();
    await expect(first).rejects.toThrow("boom");
    await expect(second).resolves.toEqual(["p1"]);
    expect(actions.setBookmark).toHaveBeenCalledTimes(2);
    expect(actions.setBookmark).toHaveBeenLastCalledWith("p1", false, "tok", null);
  });
});

describe("제보 사진은 가게를 만들기 전에 거른다 (Codex PR #21 #1)", () => {
  const report = (photos: File[]) => ({
    name: "새우집", lat: 37.5, lng: 127, menus: [], sides: [], hoursNote: null, photos, naverPlaceUrl: null, duplicateOf: null,
  });
  const big = (mb: number) => new File([new Uint8Array(mb * 1024 * 1024)], "big.jpg", { type: "image/jpeg" });

  it("합계 30MB를 넘으면 문구로 throw하고 가게 만들기 액션은 부르지 않는다", async () => {
    turnstile.turnstileToken.mockResolvedValue("tok");
    await expect(submitReport(report([big(9), big(9), big(9), big(9)]) as never, "2026-09-24T00:00:00Z")).rejects.toThrow(
      UPLOAD_TOO_LARGE_MESSAGE,
    );
    expect(actions.submitReport).not.toHaveBeenCalled();
  });

  it("범위 안이면 가게를 만든 뒤 사진을 올린다", async () => {
    turnstile.turnstileToken.mockResolvedValue("tok");
    actions.submitReport.mockResolvedValue(ok({ id: "p1" }));
    actions.addPlacePhotos.mockResolvedValue(ok({ id: "p1", photos: [{}] }));
    await submitReport(report([big(2)]) as never, "2026-09-24T00:00:00Z");
    expect(actions.submitReport).toHaveBeenCalledTimes(1);
    expect(actions.addPlacePhotos).toHaveBeenCalledTimes(1);
  });
});
