import { headers } from "next/headers";
import { edgeRateLimitOk } from "@/lib/server/edge-rate-limit";
import { clientIp } from "@/lib/server/ip-hash";
import { pingDatabase } from "@/lib/server/keepalive";

/**
 * keepalive 전용(`.github/workflows/keepalive.yml`). `GET /`은 사이트 생존만 보여 준다 — 캐시·가로채기 밖에서 DB를 실제로 읽는 자리가 필요했다
 * (plan home-isr C5). 본문 없이 상태 코드만: 204 = DB 응답, 503 = 실패(워크플로가 디스코드로 알린다, D7), 429 = 같은 IP가 60초에 20번 넘게.
 * 공개·무인증이라 쓰기와 같은 엣지 레이트 리밋을 앞에 둔다 — 히트마다 Next 서버 로드 + DB 1회라 두드리면 비용이다(security-reviewer 2026-10-14).
 */
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  if (!(await edgeRateLimitOk(clientIp(await headers())))) return new Response(null, { status: 429 });
  const ok = await pingDatabase();
  return new Response(null, { status: ok ? 204 : 503, headers: { "Cache-Control": "no-store" } });
}
