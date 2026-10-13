import { pingDatabase } from "@/lib/server/keepalive";

/**
 * keepalive 전용(`.github/workflows/keepalive.yml`). `GET /`은 사이트 생존만 보여 준다 — 캐시·가로채기 밖에서 DB를 실제로 읽는 자리가 필요했다
 * (plan home-isr C5). 본문 없이 상태 코드만: 204 = DB 응답, 503 = 실패(워크플로가 디스코드로 알린다, D7). 봇이 두드려도 공개 뷰 1행 읽기뿐이다.
 */
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const ok = await pingDatabase();
  return new Response(null, { status: ok ? 204 : 503, headers: { "Cache-Control": "no-store" } });
}
