#!/usr/bin/env python3
"""실사용자 수치 — Cloudflare Web Analytics(RUM) + Workers 호출 통계를 GraphQL로 읽는다 (plan home-isr C6, decisions 2026-10-14).

전후 비교는 "같은 방법"이어야 한다: perf-probe.sh가 바이트를, 이 스크립트가 한국 실사용자 LCP·첫 바이트 대기·워커 CPU를 잰다.

사용: scripts/rum-probe.py [--after 2026-09-29 2026-10-13] [--before 2026-09-23 2026-09-28] [--country KR]
인증: wrangler 로그인 토큰(`wrangler whoami`가 갱신한다) — `~/Library/Preferences/.wrangler/config/default.toml`의 oauth_token. 표준 라이브러리만.

알아 둔 것(2026-10-14 실측): rum* 데이터셋은 이 토큰으로 읽히지만 REST `rum/site_info/list`는 403이라 siteTag는 dimension으로 찾는다.
countryName 값은 "KR"("South Korea" 아님). 시간 값은 **마이크로초**. 레이트 리밋은 5분에 ~20쿼리(introspection 포함) — 걸리면 320초 쉬고 재시도.
`workersInvocationsAdaptive`엔 count가 없다(sum{requests}). 표본은 샘플링 추정이라 10% 단위로 흔들리고 LCP가 0으로 빠진 이벤트가 섞인다 —
p75·LCP 요소·첫 바이트 대기를 보고 p50 일부는 믿지 않는다.
"""
import argparse
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

API = "https://api.cloudflare.com/client/v4"
SCRIPT = "saeu-map"


def token() -> str:
    path = os.path.expanduser("~/Library/Preferences/.wrangler/config/default.toml")
    try:
        cfg = open(path, encoding="utf-8").read()
    except OSError:
        sys.exit("wrangler 로그인 토큰이 없다 — `pnpm exec wrangler login` 뒤 다시")
    m = re.search(r'oauth_token\s*=\s*"([^"]+)"', cfg)
    if not m:
        sys.exit("oauth_token을 못 읽었다")
    return m.group(1)


HEADERS = {"Authorization": f"Bearer {token()}", "Content-Type": "application/json"}


def rest(path: str) -> dict:
    req = urllib.request.Request(API + path, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=30) as f:
        return json.load(f)


ACCOUNT = rest("/accounts")["result"][0]["id"]


def gql(query: str, variables: dict) -> tuple[dict | None, str | None]:
    for _ in range(3):
        body = json.dumps({"query": query, "variables": variables}).encode()
        req = urllib.request.Request(API + "/graphql", data=body, headers=HEADERS)
        try:
            with urllib.request.urlopen(req, timeout=60) as f:
                data = json.load(f)
        except urllib.error.HTTPError as e:
            return None, f"HTTP {e.code}"
        errors = data.get("errors") or []
        if errors and "Rate limiter" in errors[0].get("message", ""):
            print("   (레이트 리밋 — 320초 대기)", flush=True)
            time.sleep(320)
            continue
        if errors:
            return None, errors[0]["message"][:300]
        return data["data"]["viewer"]["accounts"][0], None
    return None, "레이트 리밋 재시도 초과"


def run(dataset: str, flt: dict, dims: list[str], quant: list[str] = (), sums: list[str] = (), count: bool = True, limit: int = 10, order: str | None = None):
    sel = (
        ("count " if count else "")
        + (f"dimensions{{{' '.join(dims)}}} " if dims else "")
        + (f"quantiles{{{' '.join(quant)}}} " if quant else "")
        + (f"sum{{{' '.join(sums)}}}" if sums else "")
    )
    order_by = f",orderBy:[{order}]" if order else ""
    query = (
        f"query($a:String!,$f:{dataset}Filter_InputObject!){{viewer{{accounts(filter:{{accountTag:$a}})"
        f"{{{dataset}(limit:{limit},filter:$f{order_by}){{{sel}}}}}}}}}"
    )
    account, err = gql(query, {"a": ACCOUNT, "f": flt})
    time.sleep(2)
    return (account[dataset] if account else None), err


def seconds(v):
    return "-" if v is None else f"{v / 1e6:.2f}s"


def millis(v):
    return "-" if v is None else f"{v / 1000:.0f}ms"


SHORT = {"largestContentfulPaint": "LCP", "firstContentfulPaint": "FCP", "interactionToNextPaint": "INP", "cumulativeLayoutShift": "CLS"}


def show(title: str, rows, err, fmt=seconds) -> None:
    print(f"\n== {title}")
    if err:
        print("   error:", err)
        return
    if not rows:
        print("   (데이터 없음)")
    for r in rows:
        q = {}
        for k, v in (r.get("quantiles") or {}).items():
            name = k
            for long, short in SHORT.items():
                name = name.replace(long, short)
            q[name] = v if "CLS" in name else fmt(v)
        print("  ", r.get("dimensions"), f"n={r['count']}" if "count" in r else "", r.get("sum") or "", q)


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--after", nargs=2, metavar=("FROM", "TO"), default=["2026-09-29", "2026-10-13"], help="비교 '후' 구간(기본: perf-diet 배포 뒤 2주)")
    p.add_argument("--before", nargs=2, metavar=("FROM", "TO"), default=None, help="비교 '전' 구간(없으면 생략)")
    p.add_argument("--country", default="KR")
    args = p.parse_args()

    WV, PF, WK = "rumWebVitalsEventsAdaptiveGroups", "rumPerformanceEventsAdaptiveGroups", "workersInvocationsAdaptive"
    rows, err = run("rumPageloadEventsAdaptiveGroups", {"date_geq": args.after[0], "date_leq": args.after[1]}, ["siteTag"], limit=3)
    if not rows:
        sys.exit(f"Web Analytics 사이트를 못 찾았다: {err}")
    site = rows[0]["dimensions"]["siteTag"]
    print(f"site ok · 페이지뷰(후 구간): {rows[0]['count']}")

    vitals = ["largestContentfulPaintP50", "largestContentfulPaintP75", "largestContentfulPaintP90", "firstContentfulPaintP75", "interactionToNextPaintP75", "cumulativeLayoutShiftP75"]
    for label, span in [("후", args.after), ("전", args.before)]:
        if not span:
            continue
        base = {"siteTag": site, "date_geq": span[0], "date_leq": span[1], "countryName": args.country}
        show(f"Web Vitals · {label} {span[0]}~{span[1]} · {args.country} · 기기별", *run(WV, base, ["deviceType"], vitals))
        show(f"Web Vitals · {label} · 경로별(LCP p75)", *run(WV, base, ["requestPath"], ["largestContentfulPaintP75", "firstContentfulPaintP75"], limit=8, order="count_DESC"))
        show(f"홈 LCP 요소 · {label}", *run(WV, {**base, "requestPath": "/"}, ["largestContentfulPaintElement", "largestContentfulPaintObjectPath", "deviceType"], ["largestContentfulPaintP75"], limit=6, order="count_DESC"))
        show(f"Navigation Timing · {label} · 기기별", *run(PF, base, ["deviceType"], ["connectionTimeP75", "requestTimeP50", "requestTimeP75", "responseTimeP75", "firstPaintP75", "firstContentfulPaintP75", "pageLoadTimeP75"]))
        wk = {"date_geq": span[0], "date_leq": span[1], "scriptName": SCRIPT}
        show(f"Workers · {label} · 상태별", *run(WK, wk, ["status"], ["cpuTimeP50", "cpuTimeP90", "requestDurationP50", "requestDurationP75", "requestDurationP90", "wallTimeP50"], ["requests"], count=False), fmt=millis)
        show(f"Workers · {label} · 콜로별(요청 많은 순 — Smart Placement·봇 분포)", *run(WK, {**wk, "status": "success"}, ["coloCode"], ["requestDurationP50", "cpuTimeP50"], ["requests"], count=False, limit=8, order="sum_requests_DESC"), fmt=millis)


if __name__ == "__main__":
    main()
