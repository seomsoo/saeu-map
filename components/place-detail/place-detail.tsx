"use client";

import { useEffect, useRef } from "react";
import { ReviewForm } from "@/components/review/review-form";
import { SectionBand } from "@/components/ui/section-band";
import { isAllowedNaverPlaceUrl } from "@/lib/naver-links";
import type { Place, PlaceSummary, Review } from "@/lib/types";
import { ActionRow } from "./action-row";
import { ContributionBand } from "./contribution-band";
import { OwnerRequestSheet } from "./owner-request-sheet";
import { ReasonSheet } from "./reason-sheet";
import { SuggestSheet } from "./suggest-sheet";
import { FooterLinks } from "./footer-links";
import { PlaceInfo } from "./info-rows";
import { MenuList } from "./menu-list";
import { NewPlaceBanner } from "./new-place-banner";
import { PhotoArea } from "./photo-area";
import { PhotoViewer } from "./photo-viewer";
import { PlaceHeader } from "./place-header";
import { ReviewSection } from "./review-section";
import { SidesRow } from "./sides-row";
import { usePlaceDetail } from "./use-place-detail";

export interface PlaceDetailProps {
  /** 목록 요약(plan perf-diet B1). 전체(`Place`)를 받으면 재요청 없이 바로 그린다 — 쓰기 응답·직접 진입이 그렇다 */
  place: PlaceSummary;
  /** 서버 렌더 시각(ISO) — 상대 시간·낙관적 확인일의 기준 */
  now: string;
  /** 찜했나 — 모름(loading)·못 읽음(error)을 따로 든다(ActionRow) */
  bookmarked: boolean | "loading" | "error";
  /** 이 세션에서 이미 "다녀왔어요"를 누른 가게 */
  checked: boolean;
  initialReviews?: Review[] | undefined;
  /** 제보 완료 "리뷰도 남겨볼래요?"로 들어옴 — 열리자마자 리뷰 게이트(→ 폼). 한 번 쓰고 부모가 지운다 */
  autoReview?: boolean | undefined;
  onAutoReviewConsumed?: (() => void) | undefined;
  onPatchPlace: (place: Place) => void;
  onChecked: (placeId: string) => void;
  onToggleBookmark: () => void;
  onNotice: (message: string) => void;
}

/**
 * 화면 2 — 가게 상세 본문 (spec 4.2 순서 1~9 엄수). 바텀시트 detail 모드 안에 들어간다.
 * 확인 줄(3번)은 해체됐다 — 신선도는 상호 아래 캡션, 액션은 사이드와 리뷰 사이 기여 블록.
 * 닫기 ✕는 본문이 아니라 시트 헤더에 있다(bottom-sheet의 onDismiss).
 */
export function PlaceDetail({
  place,
  now,
  bookmarked,
  checked,
  initialReviews,
  autoReview = false,
  onAutoReviewConsumed,
  onPatchPlace,
  onChecked,
  onToggleBookmark,
  onNotice,
}: PlaceDetailProps) {
  const d = usePlaceDetail({
    place,
    now,
    initialReviews,
    checked,
    onPatchPlace,
    onChecked,
    onNotice,
  });
  // 외부 링크는 화이트리스트 호스트만 (규칙 3의 링크판)
  const naverUrl = isAllowedNaverPlaceUrl(d.place.naverPlaceUrl) ? d.place.naverPlaceUrl : null;

  // 제보 완료에서 넘어온 리뷰 의도는 한 번만 — ref라 StrictMode 이중 effect에도 게이트가 두 번 서지 않는다
  const autoHandled = useRef(false);
  const { writeReview } = d;
  useEffect(() => {
    if (!autoReview || autoHandled.current) return;
    autoHandled.current = true;
    onAutoReviewConsumed?.();
    writeReview();
  }, [autoReview, onAutoReviewConsumed, writeReview]);

  return (
    <article aria-label={`${place.name} 상세`}>
      {/* 1 */}
      <PhotoArea place={d.place} loading={!d.detailReady} onPickPhotos={d.uploadPhotos} onOpenPhoto={d.openPhoto} />
      {/* 2 */}
      <PlaceHeader place={d.place} now={now} />
      {d.place.isNew && <NewPlaceBanner />}
      {/* 3 — 주소·지번·영업시간 한 블록 */}
      <PlaceInfo
        place={d.place}
        loading={!d.detailReady}
        onCopy={d.copyAddress}
        onSuggestHours={() => {
          d.openSuggest("hours");
        }}
        onSuggestAddress={() => {
          d.openSuggest("address");
        }}
      />
      {/* 4 */}
      <ActionRow
        bookmarked={bookmarked}
        onRoute={d.openRoute}
        onShare={d.share}
        onToggleBookmark={onToggleBookmark}
      />
      <SectionBand />
      {/* 5 */}
      <MenuList
        menus={d.place.menus}
        loading={!d.detailReady}
        onSuggest={() => {
          d.openSuggest("menus");
        }}
      />
      {/* 6 */}
      <SidesRow
        sides={d.place.sides}
        onSuggest={() => {
          d.openSuggest("sides");
        }}
      />
      <SectionBand />
      {/* 7 — 구 3(확인 줄)의 액션 자리. 신선도는 상호 아래 캡션, 여기는 "그래서 뭘 하면 되나"만 */}
      <ContributionBand
        place={d.place}
        now={now}
        done={d.done}
        onCheckIn={d.checkIn}
        hasMyReview={d.hasMyReview}
        onWriteReview={d.writeReview}
      />
      <SectionBand />
      {/* 8 */}
      <ReviewSection
        status={d.status}
        reviews={d.reviews}
        naverUrl={naverUrl}
        myReviewId={d.myReviewId}
        onRetry={d.retryReviews}
        onEdit={d.editReview}
        onDelete={d.deleteReview}
      />
      <SectionBand />
      {/* 9 */}
      <FooterLinks
        onSuggest={() => {
          d.openReason("flag");
        }}
        onReport={() => {
          d.openReason("report");
        }}
        onOwner={d.openOwner}
      />
      {/* 하단 [정보 수정 제안]·[신고] — 사유 시트(탭이 곧 제출). 접수는 Phase 6 관리자 큐로 */}
      {d.reasonKind !== null && (
        <ReasonSheet
          place={place}
          kind={d.reasonKind}
          onSubmitted={d.handleReasoned}
          onClose={d.closeReason}
        />
      )}
      {/* 하단 [사장님이신가요?] — 요청 폼. 답은 화면이 아니라 연락처로 간다 */}
      {d.ownerOpen && (
        <OwnerRequestSheet
          place={place}
          onSubmitted={d.handleOwnerRequested}
          onClose={d.closeOwner}
        />
      )}
      {/* 값 폼 시트 — 영업시간·주소·대표 메뉴·사이드. 접수는 Phase 6 관리자 큐로 */}
      {d.suggestField !== null && (
        <SuggestSheet
          place={d.place}
          field={d.suggestField}
          now={now}
          onSubmitted={d.handleSuggested}
          onClose={d.closeSuggest}
        />
      )}
      {/* 화면 5 변형 (b) — 리뷰 폼. 뷰어와 같은 top layer 오버레이 */}
      {d.reviewForm && (
        <ReviewForm
          placeId={place.id}
          placeName={place.name}
          now={now}
          initial={d.reviewForm.initial}
          onSaved={d.handleReviewSaved}
          onClose={d.closeReviewForm}
        />
      )}
      {/* 변형 (e) — 전체 화면 사진 뷰어. body 포털이라 시트 밖(top layer)에 뜬다. */}
      {d.photoIndex !== null && (
        <PhotoViewer
          photos={d.place.photos}
          initialIndex={d.photoIndex}
          placeName={d.place.name}
          onClose={d.closePhoto}
          onReport={d.reportPhoto}
        />
      )}
    </article>
  );
}
