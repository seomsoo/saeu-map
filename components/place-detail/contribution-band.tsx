import { Button, buttonVariants } from "@/components/ui/button";
import { checkSentence } from "@/lib/places";
import { cx } from "@/lib/cx";
import type { PlaceSummary } from "@/lib/types";

interface ContributionBandProps {
  place: PlaceSummary;
  now: string;
  /** 이 세션에서 이미 확인함(핀당 하루 1회) 또는 낙관적 반영 중 */
  done: boolean;
  /** 이 가게에 이미 쓴 내 리뷰가 있으면 이 블록의 리뷰 버튼을 뺀다 — 수정·삭제는 아래 리뷰 행이 갖는다 */
  /** 모름(loading)이면 [리뷰 남기기] 비활성 — 이미 쓴 사람에게 "남기기"를 약속하지 않는다. 못 읽음(error)이면 누를 수 있고 게이트가 세션을 다시 읽는다 */
  hasMyReview: boolean | "loading" | "error";
  onCheckIn: () => void;
  onWriteReview: () => void;
}

/**
 * 7. 기여 블록 — 사이드와 리뷰 사이. 확인 줄(정보 행 안에 액션 pill)을 해체해 액션만 여기로 모았다.
 * 신선도 자체는 상호 아래 캡션이 이미 말하므로 여기선 "그래서 뭘 하면 되나"만 남긴다.
 * 누르면 즉시 +1·오늘 확인으로 바뀌고 버튼은 틴트 "확인했어요"(더 못 누름). 실패는 부모가 원복 + 토스트.
 */
export function ContributionBand({
  place,
  now,
  done,
  hasMyReview,
  onCheckIn,
  onWriteReview,
}: ContributionBandProps) {
  return (
    <section aria-labelledby="place-contribution-heading" className="px-5 pt-4 pb-4">
      <h3 id="place-contribution-heading" className="text-body-l-semibold text-fg">
        여기 다녀오셨나요?
      </h3>
      <p className="mt-0.5 text-caption-l-regular text-fg-tertiary">
        {checkSentence(place, now)}
      </p>
      <div className="mt-3 flex gap-2">
        {done ? (
          <span
            role="status"
            className={cx(buttonVariants({ variant: "tint", size: "lg" }), "flex-1")}
          >
            <span className="icon-[ci--check] size-4" aria-hidden="true" />
            확인했어요
          </span>
        ) : (
          <Button variant="outline" size="lg" className="flex-1" onClick={onCheckIn}>
            <span className="icon-[ci--check] size-4" aria-hidden="true" />
            다녀왔어요
          </Button>
        )}
        {hasMyReview !== true && (
          <Button
            variant="outline"
            size="lg"
            className="flex-1"
            disabled={hasMyReview === "loading"}
            onClick={onWriteReview}
          >
            리뷰 남기기
          </Button>
        )}
      </div>
    </section>
  );
}
