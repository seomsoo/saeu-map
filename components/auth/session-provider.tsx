"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useOverlayHistory } from "@/components/ui/use-overlay-history";
import {
  deleteAccount as requestDeleteAccount,
  forgetSessionFailure,
  getSession,
  rememberSession,
  rememberSessionFailure,
  SESSION_UNKNOWN_MESSAGE,
  signInWithKakao,
  signOut as requestSignOut,
  updateNickname as requestUpdateNickname,
} from "@/lib/data";
import { pushOverlayHistoryEntry } from "@/lib/history-state";
import type { Session } from "@/lib/types";
import { LOGIN_FAILED_MESSAGE, LoginSheet, type LoginReason } from "./login-sheet";

/**
 * 세션을 아는가 — 모름(loading·error)과 세션(ready)을 타입으로 가른다. `Session | null`(null = 모름)을 쓰면 `session?.userId ?? null`이
 * 모름을 방문자로 읽는다(Codex PR #30 #2·#3·#4 — CLAUDE.md "모름과 없음을 가른다"). 세션은 HTML에 없어 마운트 뒤 읽는다(plan home-isr).
 */
export type SessionState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; session: Session };

export interface SessionContextValue {
  /** 그동안 프로필 버튼은 익명 아이콘, 하트는 비활성, 찜 칩은 스켈레톤·에러 */
  sessionState: SessionState;
  /**
   * 로그인 게이트 — 이미 카카오면 즉시 true, 아니면 로그인 시트를 띄우고 로그인 성공(true)/닫기(false)로 resolve.
   * 호출자는 true를 받은 뒤 하려던 일(리뷰 폼·내 활동)을 이어 간다 = spec 5 "완료 후 쓰던 화면으로 복귀".
   * 세션을 모르면 판정하지 않는다 — 읽는 중이면 기다리고, 실패한 뒤면 다시 읽는다. 그래도 모르면 시트가 아니라
   * `SESSION_UNKNOWN_MESSAGE`로 거부한다(카카오 사용자에게 "로그인이 필요해요"를 띄우지 않는다) — 호출자는 토스트로 알린다.
   */
  requireLogin: (reason: LoginReason) => Promise<boolean>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  updateNickname: (nickname: string) => Promise<void>;
  /** 세션을 다시 읽어 온다 — 이 컨텍스트 밖에서 세션이 바뀌었을 때(dev 관리자 토글) 화면을 맞춘다 */
  refreshSession: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

/** 첫 렌더에서 주소의 `login=fail&intent=…`를 읽는다(SSR에는 window가 없다 → null) */
function readFailedIntent(): LoginReason | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  if (params.get("login") !== "fail") return null;
  return params.get("intent") === "review" ? "review" : "me";
}

interface Prompt {
  reason: LoginReason;
  resolve: (ok: boolean) => void;
}

/** 한 번만 만드는 약속(useState 지연 초기화 — 렌더 중 ref 접근은 react-hooks 린트가 막는다). 첫 읽기가 시작되기 전에 게이트가 기다릴 자리 */
function createReady(): { promise: Promise<void>; resolve: () => void } {
  const ready = {
    resolve: (): void => {},
    promise: Promise.resolve(),
  };
  ready.promise = new Promise<void>((r) => {
    ready.resolve = r;
  });
  return ready;
}

/**
 * 세션 컨텍스트 + 로그인 시트(화면 5 변형 (a)). 시트는 여기서 직접 렌더한다 — PlaceSheet에 prop을 꿰지 않는다.
 * 시트는 히스토리 엔트리 하나(saeuOverlay)를 쌓고, 닫힘은 popstate로 정리된 뒤에야 호출자에게 결과가 간다
 * (그래야 로그인 직후 여는 리뷰 폼의 엔트리를 늦은 back()이 삼키지 않는다 — use-overlay-history).
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  // 세션은 HTML에 싣지 않는다 — 지도 페이지는 캐시되는 완성본이라 사람마다 다른 값이 들어갈 수 없다(plan home-isr, perf-diet A3 되돌림).
  // 마운트 때 한 번 읽는 동안(null) 프로필 버튼은 익명 아이콘이다.
  const [session, setSession] = useState<Session | null>(null);
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  /** state의 거울 — 핸들러가 재구독 없이 읽고, setState 업데이터 안에서 부수효과(히스토리·resolve)를 내지 않는다 */
  const promptRef = useRef<Prompt | null>(null);
  /** 닫히는 중에 정해진 결과 — popstate 정리 뒤 resolve한다 */
  const resultRef = useRef(false);

  /** 콜백이 `login=fail`로 돌려보냈다 — 같은 이유의 시트를 오류 줄과 함께 다시 연다(`login=ok`는 지도 화면이 intent로 이어 간다) */
  const [failedReason, setFailedReason] = useState<LoginReason | null>(readFailedIntent);

  /**
   * 세션을 바꾸는 요청은 전부 여기를 지난다 — 순번을 잡고, 돌아왔을 때 그 사이 다른 요청이 시작됐으면 버린다.
   * 리뷰 저장 뒤의 갱신(기다리지 않는다)이 로그아웃·탈퇴보다 늦게 돌아오면 옛 카카오 세션을 되살렸다(Codex PR #18 #1).
   * 쓰기 자체는 이미 일어났고 화면에 무엇을 보일지만 가른다 — 마지막에 **시작한** 요청이 이긴다.
   */
  const seq = useRef(0);
  /** state의 거울 — 첫 응답을 기다린 뒤의 게이트 판정이 낡은 클로저가 아니라 지금 값을 본다 */
  const sessionRef = useRef<Session | null>(null);
  /**
   * 첫 세션 응답(성공·실패, 가장 최근에 시작한 요청 기준)을 기다리는 약속. 세션이 HTML에 없어 응답 전 0.3~2초는 `session`이 null이라
   * 카카오 사용자도 "익명"으로 판정돼 로그인 시트가 떴다(reviewer 2026-10-14 P3) — 게이트는 이 약속 뒤에 판정한다.
   */
  const [ready] = useState(createReady);
  /** 세션을 한 번도 못 받은 채 마지막 읽기가 실패했나 — 찜 칩이 영원히 로딩으로 남지 않고 에러·다시 시도를 보인다(Codex PR #30 #2) */
  const [readFailed, setReadFailed] = useState(false);
  /** state의 거울 — 게이트가 "실패한 뒤"면 다시 읽는다 */
  const readFailedRef = useRef(false);
  /** 가장 최근에 시작한 세션 요청의 끝(거부하지 않는다) — 모를 때 게이트가 기다린다. 첫 요청 전엔 첫 응답 약속 */
  const latestRead = useRef<Promise<unknown>>(ready.promise);
  const settleSession = useCallback((request: Promise<Session>): Promise<void> => {
    const mine = ++seq.current;
    // 다시 읽는 동안 쓰기는 응답을 기다린다 — 실패 표식이 남으면 재읽기 중에도 쓰기가 바로 실패했다(reviewer 2026-12-11 #3). 화면의 로딩은 refreshSession이
    readFailedRef.current = false;
    forgetSessionFailure();
    const run = (async () => {
      try {
        const next = await request;
        if (mine === seq.current) {
          sessionRef.current = next;
          setSession(next);
        }
      } catch (error) {
        // 최신 요청이고 아직 세션을 모를 때만 실패로 — 늦게 온 옛 요청의 실패가 아는 행위자를 지우지 않는다(Codex PR #30 #3)
        if (mine === seq.current && sessionRef.current === null) {
          readFailedRef.current = true;
          setReadFailed(true);
          rememberSessionFailure(); // 기다리던 쓰기는 방문자로 나가지 않고 실패한다
        }
        throw error;
      } finally {
        if (mine === seq.current) ready.resolve();
      }
    })();
    latestRead.current = run.catch(() => undefined);
    return run;
  }, [ready]);

  useEffect(() => {
    // 그 뒤의 변화(OAuth 콜백·다른 탭)는 refreshSession·settleSession이 맞춘다
    // 네트워크에서 끊기면(뒤로 가기·새로고침이 요청을 자름) 익명으로 남긴다 — 잡지 않으면 unhandledrejection이 Sentry에 간다(SAEU-MAP-4, 2026-09-18)
    // StrictMode의 두 번째 effect가 순번을 올려 첫 요청은 버려진다 — alive ref와 같은 효과
    // 실패는 settleSession이 순번을 보고 처리한다(쓰기는 오류로 끝나고 화면은 에러·다시 시도) — 여기선 거부만 삼킨다
    settleSession(getSession()).catch(() => undefined);
    // 주소의 login·intent를 지운다 — 새로고침에 시트가 또 뜨지 않게 (상태는 위 초기값이 이미 읽었다)
    const params = new URLSearchParams(window.location.search);
    if (params.get("login") === "fail") {
      params.delete("login");
      params.delete("intent");
      const rest = params.toString();
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${rest ? `?${rest}` : ""}`);
    }
  }, [settleSession]);

  /** 쓰기 래퍼(lib/data.ts)가 Turnstile 전에 잡을 세션 id — 바뀔 때마다 알려 준다. null(첫 응답 전 = 모름)은 알리지 않는다: 그동안의 쓰기는 응답을 기다린다 */
  useEffect(() => {
    if (session !== null) rememberSession(session);
  }, [session]);

  const refreshSession = useCallback(() => {
    setReadFailed(false); // 다시 읽는 동안은 로딩
    return settleSession(getSession());
  }, [settleSession]);

  /** 세션을 알 때까지 — 실패한 뒤면 다시 읽고, 기다리는 사이 새 요청이 시작되면 그 끝까지 기다린다. 끝나도 모르면 false */
  const knowSession = useCallback(async (): Promise<boolean> => {
    if (readFailedRef.current) void refreshSession().catch(() => undefined); // 결과는 아래에서 sessionRef로 본다
    for (let read = latestRead.current; sessionRef.current === null; read = latestRead.current) {
      await read;
      if (read === latestRead.current) break;
    }
    return sessionRef.current !== null;
  }, [refreshSession]);

  const finish = useCallback(() => {
    const current = promptRef.current;
    promptRef.current = null;
    setPrompt(null);
    current?.resolve(resultRef.current);
  }, []);
  const closePrompt = useOverlayHistory(prompt !== null, finish);

  /** 판정 본체 — 응답을 아는 상태에서 동기로 연다(히스토리 엔트리는 클릭과 같은 태스크에, 테스트도 동기 기대) */
  const gate = useCallback((reason: LoginReason): Promise<boolean> => {
    if (sessionRef.current?.provider === "kakao") return Promise.resolve(true);
    return new Promise<boolean>((resolve) => {
      const previous = promptRef.current;
      previous?.resolve(false); // 겹쳐 열리면 앞 요청은 취소로 본다 (엔트리는 이미 있다)
      if (!previous) pushOverlayHistoryEntry();
      // 새 요청은 항상 취소에서 출발한다 — 지난 성공이 남아 있으면 뒤로가기로 닫아도 true가 된다 (Codex PR #8 #1)
      resultRef.current = false;
      const next: Prompt = { reason, resolve };
      promptRef.current = next;
      setPrompt(next);
    });
  }, []);

  const requireLogin = useCallback(
    async (reason: LoginReason): Promise<boolean> => {
      // 모르면 판정하지 않는다 — 응답이 카카오면 시트 없이 통과. 읽기가 실패한 채 판정하면 카카오 사용자에게 시트가 떴다(reviewer 2026-12-11 #1).
      // 알면 await 없이 동기로 연다(히스토리 엔트리를 클릭과 같은 태스크에)
      if (sessionRef.current === null && !(await knowSession())) throw new Error(SESSION_UNKNOWN_MESSAGE);
      return gate(reason);
    },
    [knowSession, gate],
  );

  const settle = useCallback(
    (ok: boolean) => {
      resultRef.current = ok;
      closePrompt();
    },
    [closePrompt],
  );

  const handleDismiss = useCallback(() => {
    settle(false);
  }, [settle]);
  const dismissFailed = useCallback(() => {
    setFailedReason(null);
  }, []);

  /** OAuth를 시작한다 — 돌아올 곳은 지금 경로 + 하려던 일(intent). 콜백이 `login=ok`를 붙여 보내면 화면이 이어 간다 */
  const startKakao = useCallback((reason: LoginReason) => {
    const url = new URL(window.location.href);
    url.searchParams.set("intent", reason);
    return signInWithKakao(`${url.pathname}${url.search}`);
  }, []);

  const signOut = useCallback(() => settleSession(requestSignOut()), [settleSession]);
  const deleteAccount = useCallback(() => settleSession(requestDeleteAccount()), [settleSession]);
  const updateNickname = useCallback((nickname: string) => settleSession(requestUpdateNickname(nickname)), [settleSession]);

  const sessionState = useMemo<SessionState>(
    () => (session !== null ? { status: "ready", session } : { status: readFailed ? "error" : "loading" }),
    [session, readFailed],
  );
  const value = useMemo<SessionContextValue>(
    () => ({ sessionState, requireLogin, signOut, deleteAccount, updateNickname, refreshSession }),
    [sessionState, requireLogin, signOut, deleteAccount, updateNickname, refreshSession],
  );

  return (
    <SessionContext.Provider value={value}>
      {children}
      {prompt && (
        <LoginSheet reason={prompt.reason} signIn={() => startKakao(prompt.reason)} onDismiss={handleDismiss} />
      )}
      {!prompt && failedReason && (
        <LoginSheet
          reason={failedReason}
          initialError={LOGIN_FAILED_MESSAGE}
          signIn={() => startKakao(failedReason)}
          onDismiss={dismissFailed}
        />
      )}
    </SessionContext.Provider>
  );
}

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession은 SessionProvider 안에서만 쓸 수 있다");
  return value;
}
