import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { sameOriginPath } from "@/lib/safe-next";
import { expirePlaceFromRoute } from "@/lib/server/cache-tags";
import { reportError } from "@/lib/server/observe";
import { forgetPhotoObjects, photoKeys } from "@/lib/server/photos";
import { adminClient, userClient } from "@/lib/server/supabase";
import { isReadOnly } from "@/lib/server/write-gate";

/**
 * 카카오 OAuth 콜백 (decisions 2026-09-10 "OAuth + 서버 병합").
 * 1) 이 요청이 들고 온 **옛 쿠키**가 익명 세션이면 그 uid를 잡아 두고(소유 증명은 쿠키 자체)
 * 2) code를 세션으로 바꾼다(새 쿠키) — 처음이면 카카오 유저가 새로 생기고, 재로그인이면 기존 유저다
 * 3) 옛 익명 uid의 찜·확인·제보·사진·신고·이력을 새 uid로 옮기고 익명 유저를 지운다(secret key RPC)
 * 4) 돌아갈 곳(`next`, 같은 사이트 경로만)으로 `?login=ok|fail`을 붙여 보낸다 — 화면이 하려던 일(intent)을 이어 간다
 */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = sameOriginPath(url.searchParams.get("next"), url.origin);
  const back = (status: "ok" | "fail"): Response => {
    const target = new URL(next, url.origin);
    target.searchParams.set("login", status);
    return NextResponse.redirect(target);
  };
  if (!code || isReadOnly()) return back("fail");

  const db = await userClient();
  const before = await db.auth.getClaims();
  const oldUid = before.data?.claims.sub ?? null;
  const wasAnonymous = before.data?.claims.is_anonymous === true;

  const { data, error } = await db.auth.exchangeCodeForSession(code);
  if (error) return back("fail");

  if (wasAnonymous && oldUid !== null && oldUid !== data.user.id) {
    if (env.SUPABASE_SECRET_KEY === undefined) {
      // 로그인은 됐고 승계만 못 한다(secret 없는 환경) — 500 대신 기록만(코드 리뷰 #13)
      reportError("anonymous merge skipped: no secret key");
    } else {
      const { data: freed, error: mergeError } = await adminClient().rpc("admin_merge_users", {
        p_from: oldUid,
        p_into: data.user.id,
      });
      // 로그인은 됐고 승계만 실패한 상태 — 사용자를 막지 않는다. Sentry에 남긴다(익명 uid는 넣지 않는다)
      if (mergeError) reportError("anonymous merge failed", { code: mergeError.code });
      else {
        // 같은 가게에 둘 다 리뷰를 남겼으면 익명 쪽이 소프트 삭제된다 — 그 가게 캐시와 사진 객체(코드 리뷰 #6·보안 #4)
        for (const id of new Set(freed.map((r) => r.freed_place_id))) expirePlaceFromRoute(id);
        await forgetPhotoObjects(photoKeys(freed.map((r) => ({ photo_key: r.freed_photo_key }))));
      }
    }
  }
  return back("ok");
}
