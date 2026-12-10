"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "@/components/auth/session-provider";
import type { ReviewSaveResult } from "@/components/review/use-review-form";
import {
  deleteReview as requestDeleteReview,
  getPlaceDetail,
  type PhotoReportReason,
  reportPhoto as requestReportPhoto,
  SESSION_UNKNOWN_MESSAGE,
  warmWriteGate,
} from "@/lib/data";
import {
  isPhotoHistoryState,
  pushOverlayHistoryEntry,
  type SaeuHistoryState,
} from "@/lib/history-state";
import { useOverlayHistory } from "@/components/ui/use-overlay-history";
import { isMobileUserAgent, naverPlaceWebUrl, naverRouteAppUrl } from "@/lib/naver-links";
import { sortReviewsNewest } from "@/lib/reviews";
import { copyText, sharePlace } from "@/lib/share";
import type { Place, PlaceSummary, Review, SuggestField } from "@/lib/types";
import type { ReasonKind } from "./reason-sheet";
import type { ReviewsStatus } from "./review-section";
import { useCheckIn } from "./use-check-in";
import { usePhotoUpload } from "./use-photo-upload";

export { CHECKIN_FAILED_NOTICE } from "./use-check-in";

export const REVIEW_SAVED_NOTICE = "리뷰를 남겼어요";
export const REVIEW_UPDATED_NOTICE = "리뷰를 고쳤어요";
export const REVIEW_DELETE_FAILED_NOTICE = "리뷰를 삭제하지 못했어요";
export const FLAGGED_NOTICE = "알려주셔서 고마워요";
/** 값 제안은 바로 반영된다(2026-09-08) — 화면이 이미 바뀌었으니 토스트는 고맙다는 말만 한다 */
export const SUGGEST_THANKS_NOTICE = "고쳐주셔서 고마워요";
export const ADDRESS_COPIED_NOTICE = "주소를 복사했어요";
export const ADDRESS_COPY_FAILED_NOTICE = "주소를 복사하지 못했어요";
export const PHOTO_REPORTED_NOTICE = "신고를 접수했어요";
/** 사장님 요청은 답이 화면이 아니라 연락처로 온다 — 토스트가 그 약속을 한다(spec 5 "24시간 내") */
export const OWNER_REQUESTED_NOTICE = "요청을 접수했어요. 24시간 안에 연락드릴게요";
/** 실패 토스트는 뷰어 안에서 뜬다(top layer가 지도 화면 토스트를 가린다) — 문구만 여기 모아 둔다 */
export const PHOTO_REPORT_FAILED_NOTICE = "신고를 접수하지 못했어요";
/** 앱 스킴을 열고 이 시간 안에 화면이 안 가려지면(앱 없음) 웹 지도로 */
const APP_OPEN_TIMEOUT_MS = 1500;

interface UsePlaceDetailInput {
  /** 목록 요약. 전체(`Place`)를 받으면(쓰기 응답으로 갱신된 항목·`/place/[id]` 직접 진입) 재요청 없이 바로 그린다 */
  place: PlaceSummary;
  now: string;
  /** 서버가 함께 내려준 리뷰(/place/[id] 직접 진입). 있으면 클라이언트 재요청 없음. */
  initialReviews?: Review[] | undefined;
  /** 이 세션에서 이미 "다녀왔어요"을 누른 가게(핀당 하루 1회) */
  checked: boolean;
  onPatchPlace: (place: Place) => void;
  onChecked: (placeId: string) => void;
  onNotice: (message: string) => void;
}

/**
 * 전체 가게인가 — 목록에는 요약과 전체(쓰기 응답·직접 진입으로 덮인 항목)가 섞여 있다(plan perf-diet B1). `in`은 TS의 표준 좁히기다.
 */
function isFullPlace(place: PlaceSummary): place is Place {
  return "menus" in place && Array.isArray((place as Place).menus);
}

/**
 * 전체가 오기 전의 임시 객체 — 상세 전용 필드는 비어 있고, 그 자리는 `detailReady`가 false인 동안 스켈레톤이다.
 * 이 값으로 쓰기를 하면 빈 필드가 부모 목록에 확정되므로 확인·사진·제안은 ready 전엔 막는다(로드는 ~0.3s).
 */
function provisional(summary: PlaceSummary): Place {
  return {
    ...summary,
    naverPlaceUrl: null,
    photos: [],
    hoursNote: null,
    menus: summary.menu ? [summary.menu] : [],
    source: "seed",
    needsReview: false,
  };
}

/**
 * 상세 화면 상태 — 리뷰 로드(3상태), "다녀왔어요"·사진 올리기 낙관적 업데이트 + 실패 롤백,
 * 복사·공유·길찾기, 값 제안·사유·사장님 요청 시트.
 * 가게 데이터의 진실은 부모(`places` state)이고, 여기선 낙관 패치만 겹쳐 보여준다.
 */
export function usePlaceDetail({
  place,
  now,
  initialReviews,
  checked,
  onPatchPlace,
  onChecked,
  onNotice,
}: UsePlaceDetailInput) {
  const [reviews, setReviews] = useState<Review[]>(initialReviews ?? []);
  // 봇 확인(2~5초)을 확인·찜·사진·제안·신고 전에 미리 — plan write-latency 2026-09-23
  useEffect(() => {
    warmWriteGate();
  }, []);
  /* ── 전체 가게(사진·메뉴 전부·영업시간·링크, plan perf-diet B1) — 부모 목록의 항목이 이미 전체면 그게 진실이다(쓰기 응답·직접 진입으로 덮인다).
        요약이면 리뷰와 같은 요청으로 받은 전체를 쓴다. 가게 데이터의 진실은 부모(`places` state)라는 원칙 그대로다. ── */
  const [fetched, setFetched] = useState<Place | null>(null);
  const full = isFullPlace(place) ? place : fetched;
  const detailReady = full !== null;
  const base = useMemo(() => full ?? provisional(place), [full, place]);
  /** 쓰기 응답(전체)은 부모 목록과 이 화면의 전체를 같이 갱신한다 */
  const patchPlace = useCallback(
    (updated: Place) => {
      setFetched(updated); // 부모가 다시 그리기 전에도(테스트·늦은 렌더) 이 화면은 최신 전체를 본다
      onPatchPlace(updated);
    },
    [onPatchPlace],
  );
  const [status, setStatus] = useState<ReviewsStatus>(initialReviews ? "ready" : "loading");
  const [attempt, setAttempt] = useState(0);

  /* ── 리뷰·전체 로드 (컴포넌트는 place.id로 key되어 가게가 바뀌면 처음 상태에서 다시 시작) ── */
  useEffect(() => {
    if (initialReviews && attempt === 0) return; // 직접 진입은 리뷰와 함께 전체 가게도 부모 목록에 덮여 온다(map-screen seeded)
    let cancelled = false;
    const load = async () => {
      try {
        const detail = await getPlaceDetail(place.id, now);
        if (cancelled) return;
        if (!detail) {
          setStatus("error");
          return;
        }
        setReviews(detail.reviews);
        setFetched(detail.place);
        setStatus("ready");
      } catch {
        if (!cancelled) setStatus("error");
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [place.id, now, initialReviews, attempt]);

  const retryReviews = useCallback(() => {
    setStatus("loading");
    setAttempt((n) => n + 1);
  }, []);

  /* ── 다녀왔어요: 낙관 +1 → 성공 시 부모 확정, 실패 시 원복 + 토스트 (신규 패널 [맞아요]와 같은 훅) ── */
  const {
    place: checkedPlace,
    done,
    checkIn: checkInLoaded,
  } = useCheckIn({ place: base, now, checked, onPatchPlace: patchPlace, onChecked, onNotice });
  const checkIn = useCallback(() => {
    if (detailReady) checkInLoaded(); // 전체가 오기 전의 임시 객체로 쓰면 빈 필드가 확정된다
  }, [detailReady, checkInLoaded]);

  /* ── 사진 올리기: 고른 즉시 스트립에 → 성공 시 부모 확정, 실패 시 빠지고 토스트 (spec 4.2 "사진은 즉시") ── */
  const { place: shownPlace, uploadPhotos: uploadPhotosLoaded } = usePhotoUpload({
    place: checkedPlace,
    now,
    onPatchPlace: patchPlace,
    onNotice,
  });
  const uploadPhotos = useCallback(
    (files: File[]) => {
      if (detailReady) uploadPhotosLoaded(files);
    },
    [detailReady, uploadPhotosLoaded],
  );

  /* ── 복사·공유·길찾기 ── */
  const copyAddress = useCallback(() => {
    if (place.addressRoad === null) return; // 주소 없는 제보 핀은 [복사] 자체가 없다
    void copyText(place.addressRoad).then((ok) => {
      onNotice(ok ? ADDRESS_COPIED_NOTICE : ADDRESS_COPY_FAILED_NOTICE);
    });
  }, [place.addressRoad, onNotice]);

  const share = useCallback(() => {
    sharePlace(place, onNotice);
  }, [place, onNotice]);

  // 앱 스킴 폴백 타이머 — 상세를 닫거나 가게를 바꾸면(언마운트) 취소한다 (security-reviewer 2026-09-02)
  const routeFallback = useRef<(() => void) | null>(null);
  useEffect(() => () => routeFallback.current?.(), []);

  const openRoute = useCallback(() => {
    const webUrl = naverPlaceWebUrl(place);
    if (!isMobileUserAgent(navigator.userAgent)) {
      window.open(webUrl, "_blank", "noopener");
      return;
    }
    routeFallback.current?.();
    // 앱 스킴 시도 → 앱이 열리면 화면이 가려진다(visibilitychange). 안 가려지면 웹 지도로.
    const onHidden = () => {
      routeFallback.current?.();
    };
    const timer = window.setTimeout(() => {
      routeFallback.current?.();
      if (document.visibilityState === "visible") window.location.href = webUrl;
    }, APP_OPEN_TIMEOUT_MS);
    routeFallback.current = () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onHidden);
      routeFallback.current = null;
    };
    document.addEventListener("visibilitychange", onHidden);
    window.location.href = naverRouteAppUrl(place);
  }, [place]);

  /* ── 사진 뷰어 — 열린 사진의 인덱스(닫히면 null). 뷰어 자체는 place-detail이 렌더한다. ── */
  const [photoIndex, setPhotoIndex] = useState<number | null>(null);

  const openPhoto = useCallback((index: number) => {
    setPhotoIndex(index);
    // 안드로이드 뒤로가기 1회 = 뷰어만 닫기. URL은 그대로 두고 엔트리만 쌓는다(lib/history-state)
    const state: SaeuHistoryState = { saeuDetail: true, saeuPhoto: true };
    window.history.pushState(state, "", window.location.pathname);
  }, []);

  const closePhoto = useCallback(() => {
    setPhotoIndex(null);
    // 뒤로가기로 닫힌 거면 우리 엔트리는 이미 빠졌다 — 그때 back()을 또 부르면 상세까지 닫힌다
    if (isPhotoHistoryState(window.history.state)) window.history.back();
  }, []);

  // 뷰어가 떠 있는 동안만 듣는다. use-map-screen의 popstate도 함께 울리지만 경로가 그대로라
  // openDetail이 멱등 가드로 no-op이 된다(그 가드가 이 설계의 전제다).
  useEffect(() => {
    if (photoIndex === null) return;
    // 닫는 경로는 하나(closePhoto) — 엔트리를 되돌릴지는 그 안에서 히스토리 상태를 보고 정한다
    window.addEventListener("popstate", closePhoto);
    return () => {
      window.removeEventListener("popstate", closePhoto);
    };
  }, [photoIndex, closePhoto]);

  /** 접수되면 뷰어를 닫고 알린다. 실패는 그대로 reject — 뷰어가 자기 안에서 토스트를 낸다. */
  const reportPhoto = useCallback(
    async (photoId: string, reason: PhotoReportReason) => {
      await requestReportPhoto({ placeId: place.id, photoId, reason });
      closePhoto();
      onNotice(PHOTO_REPORTED_NOTICE);
    },
    [place.id, closePhoto, onNotice],
  );

  /* ── 값 제안(영업시간·주소·대표 메뉴·사이드) — 값 폼 시트. **즉시 반영**되고 운영자가 사후에 확인한다 ── */
  const [suggestField, setSuggestField] = useState<SuggestField | null>(null);
  const clearSuggest = useCallback(() => {
    setSuggestField(null);
  }, []);
  const closeSuggest = useOverlayHistory(suggestField !== null, clearSuggest);
  const openSuggest = useCallback(
    (field: SuggestField) => {
      if (!detailReady) return; // 제안 폼은 전체 값(메뉴 전부·영업시간)을 미리 채운다
      pushOverlayHistoryEntry();
      setSuggestField(field);
    },
    [detailReady],
  );
  /** 늦게 온 응답이 "이미 닫힌 시트를 또 닫는" 일이 없게 — 상태를 핸들러가 재구독 없이 읽는다 */
  const suggestOpenRef = useRef(false);
  useEffect(() => {
    suggestOpenRef.current = suggestField !== null;
  }, [suggestField]);
  const handleSuggested = useCallback(
    (updated: Place) => {
      // 쓰기는 이미 일어났다 — 갱신은 무조건 한다. 닫기·토스트만 "아직 열려 있을 때"다
      patchPlace(updated);
      if (!suggestOpenRef.current) return;
      closeSuggest();
      onNotice(SUGGEST_THANKS_NOTICE);
    },
    [patchPlace, closeSuggest, onNotice],
  );

  /* ── 하단 줄 — [정보 수정 제안]·[신고]는 사유 시트 하나가 맡는다(사유 목록만 다르다) ── */
  const [reasonKind, setReasonKind] = useState<ReasonKind | null>(null);
  const clearReason = useCallback(() => {
    setReasonKind(null);
  }, []);
  const closeReason = useOverlayHistory(reasonKind !== null, clearReason);
  const openReason = useCallback((kind: ReasonKind) => {
    pushOverlayHistoryEntry();
    setReasonKind(kind);
  }, []);
  const handleReasoned = useCallback(() => {
    // 접수 문구는 입구마다 다르다: 제안은 고마움, 신고는 접수 사실
    const notice = reasonKind === "report" ? PHOTO_REPORTED_NOTICE : FLAGGED_NOTICE;
    closeReason();
    onNotice(notice);
  }, [reasonKind, closeReason, onNotice]);

  /* ── [사장님이신가요?] — 요청 폼(정보 수정·게재 삭제). 접수는 관리자 큐로(Phase 6) ── */
  const [ownerOpen, setOwnerOpen] = useState(false);
  const clearOwner = useCallback(() => {
    setOwnerOpen(false);
  }, []);
  const closeOwner = useOverlayHistory(ownerOpen, clearOwner);
  const openOwner = useCallback(() => {
    pushOverlayHistoryEntry();
    setOwnerOpen(true);
  }, []);
  const handleOwnerRequested = useCallback(() => {
    closeOwner();
    onNotice(OWNER_REQUESTED_NOTICE);
  }, [closeOwner, onNotice]);

  /* ── 리뷰 쓰기 (화면 5 변형 (b)·(c)): 로그인 게이트 → 폼(오버레이), 본인 수정·낙관 삭제 ── */
  const { sessionState, requireLogin, refreshSession } = useSession();
  /** 세션을 알 때만 값 — 모름의 null은 "로그아웃"이 아니다: [리뷰 남기기]는 hasMyReview(null = 모름)로 가른다 */
  const readySession = sessionState.status === "ready" ? sessionState.session : null;
  const [reviewForm, setReviewForm] = useState<{ initial?: Review } | null>(null);
  // 늦게 온 게이트 결과가 닫힌 상세를 움직이지 않게 (StrictMode 이중 effect: 본문에서 true)
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  /**
   * 이 가게에 쓴 내 리뷰 — 있으면 [리뷰 남기기]가 [리뷰 수정]이 된다(핀당 1개, spec 5 스팸 4겹 2).
   * 리뷰에는 작성자 uid가 없다(DB가 내주지 않는다, decisions 2026-09-21) — 세션이 들고 있는 내 리뷰 id로 가른다.
   * 이 화면에서 방금 쓴 리뷰는 세션 갱신이 돌아오기 전에도 내 것이어야 한다(섀도 밴의 가짜 리뷰는 끝까지 세션에 없다).
   * 단 **쓴 사람에게만** — 상세를 연 채 다른 탭에서 계정이 바뀌면 그 리뷰는 더는 내 것이 아니다(security-reviewer 2026-09-22 ③).
   */
  const sessionReviewIds = readySession?.userId == null ? undefined : readySession.reviewIds;
  const [writtenHere, setWrittenHere] = useState<{ id: string; userId: string } | null>(null);
  const writtenHereId = writtenHere !== null && writtenHere.userId === readySession?.userId ? writtenHere.id : null;
  const myReview = useMemo(
    () =>
      readySession?.userId == null // 로그아웃하면 그 자리에서 아무 리뷰도 내 것이 아니다
        ? undefined
        : reviews.find((r) => r.id === writtenHereId || (sessionReviewIds?.includes(r.id) ?? false)),
    [reviews, readySession?.userId, sessionReviewIds, writtenHereId],
  );
  /** 늦게 온 게이트 결과가 최신 목록을 봐야 한다 — 로그인 직후 리렌더 전에 resolve될 수 있다 */
  const myReviewRef = useRef(myReview);
  useEffect(() => {
    myReviewRef.current = myReview;
  }, [myReview]);

  /** [리뷰 남기기]·[리뷰 수정] — 익명이면 로그인 시트, 로그인하면(또는 이미면) 폼. 게이트 뒤 폼으로 복귀(spec 5). */
  const writeReview = useCallback(() => {
    void requireLogin("review").then(
      (ok) => {
        if (!ok || !alive.current) return;
        pushOverlayHistoryEntry();
        const mine = myReviewRef.current;
        setReviewForm(mine ? { initial: mine } : {});
      },
      () => {
        if (alive.current) onNotice(SESSION_UNKNOWN_MESSAGE); // 다시 읽어도 세션을 모른다 — 시트(=비로그인 판정)가 아니라 알림
      },
    );
  }, [requireLogin, onNotice]);

  const editReview = useCallback((review: Review) => {
    pushOverlayHistoryEntry();
    setReviewForm({ initial: review });
  }, []);

  const closeReviewForm = useCallback(() => {
    setReviewForm(null);
  }, []);

  /** 저장 성공 — 새 리뷰는 맨 앞에 + 가게 확인일 갱신, 수정은 제자리 교체. 토스트는 폼이 닫힌 뒤 보인다. */
  const writerId = readySession?.userId ?? null;
  const handleReviewSaved = useCallback(
    ({ review, place: updated }: ReviewSaveResult) => {
      setReviews((prev) =>
        updated
          ? [review, ...prev.filter((r) => r.id !== review.id)]
          : prev.map((r) => (r.id === review.id ? review : r)),
      );
      if (updated) {
        patchPlace(updated);
        if (writerId !== null) setWrittenHere({ id: review.id, userId: writerId });
        void refreshSession().catch(() => undefined); // 상세를 닫았다 열어도 내 리뷰로 보이게 — 실패해도 위 표시는 남는다
      }
      onNotice(updated ? REVIEW_SAVED_NOTICE : REVIEW_UPDATED_NOTICE);
    },
    [patchPlace, onNotice, refreshSession, writerId],
  );

  /** 본인 리뷰 삭제 — 즉시 빠지고(낙관) 실패하면 제자리(최신순)로 돌아온다 + 토스트 */
  const deleteReview = useCallback(
    (id: string) => {
      const removed = reviews.find((r) => r.id === id);
      if (!removed) return;
      setReviews((prev) => prev.filter((r) => r.id !== id));
      requestDeleteReview(id).catch(() => {
        if (!alive.current) return;
        setReviews((prev) => sortReviewsNewest([...prev, removed]));
        onNotice(REVIEW_DELETE_FAILED_NOTICE);
      });
    },
    [reviews, onNotice],
  );

  return {
    place: shownPlace,
    /** 전체 가게가 왔다 — false면 사진·영업시간·메뉴 자리는 스켈레톤이고 확인·사진·제안은 막혀 있다 */
    detailReady,
    done,
    reviews,
    status,
    retryReviews,
    checkIn,
    uploadPhotos,
    copyAddress,
    share,
    openRoute,
    suggestField,
    openSuggest,
    closeSuggest,
    handleSuggested,
    reasonKind,
    openReason,
    closeReason,
    handleReasoned,
    ownerOpen,
    openOwner,
    closeOwner,
    handleOwnerRequested,
    photoIndex,
    openPhoto,
    closePhoto,
    reportPhoto,
    /** 본인 리뷰 판정용 — 없거나 세션을 아직 모르면 null(아무 리뷰도 내 것이 아니다) */
    myReviewId: myReview?.id ?? null,
    /** 이 가게에 이미 쓴 내 리뷰 — 기여 블록 버튼이 [리뷰 수정]으로 바뀐다 */
    /** 세션을 모르면 그 상태 그대로(loading·error) — 이미 쓴 사람에게 [리뷰 남기기]를 약속하지 않는다(Codex PR #30, 모름 구간 정리) */
    hasMyReview: sessionState.status === "ready" ? myReview !== undefined : sessionState.status,
    reviewForm,
    writeReview,
    editReview,
    closeReviewForm,
    handleReviewSaved,
    deleteReview,
  };
}
