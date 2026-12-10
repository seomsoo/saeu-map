import { Button } from "@/components/ui/button";

interface ActionRowProps {
  /** 모름(loading)은 비활성, 못 읽음(error)은 흐린 채 누르면 다시 읽는다 — "찜 안 함"으로 그리지 않는다(CLAUDE.md "모름과 없음을 가른다") */
  bookmarked: boolean | "loading" | "error";
  onRoute: () => void;
  onShare: () => void;
  onToggleBookmark: () => void;
}

/** 4. 버튼 줄 — [길찾기](레드 채움, 폭 2) [공유] [♡ 찜](아웃라인, 켜면 틴트 + 하트 채움). 48px, 라운드 12.
 * 확인 버튼이 기여 블록으로 내려가면서 길찾기가 이 화면의 유일한 채운 레드가 됐다. */
export function ActionRow({ bookmarked, onRoute, onShare, onToggleBookmark }: ActionRowProps) {
  return (
    <div className="grid grid-cols-4 gap-2 px-5 pb-4">
      <Button variant="brand" size="xl" className="col-span-2" onClick={onRoute}>
        <span className="icon-[ci--navigation] size-4" aria-hidden="true" />
        길찾기
      </Button>
      <Button variant="outline" size="xl" onClick={onShare}>
        <span className="icon-[ci--share-outline] size-4" aria-hidden="true" />
        공유
      </Button>
      <Button
        variant={bookmarked === true ? "tint" : "outline"}
        size="xl"
        aria-pressed={typeof bookmarked === "boolean" ? bookmarked : undefined}
        aria-label={bookmarked === "loading" ? "찜 불러오는 중" : bookmarked === "error" ? "찜 다시 불러오기" : undefined}
        disabled={bookmarked === "loading"}
        className={typeof bookmarked === "boolean" ? undefined : "opacity-40"}
        onClick={onToggleBookmark}
      >
        <span
          className={bookmarked === true ? "icon-[ci--heart-fill] size-4" : "icon-[ci--heart-outline] size-4"}
          aria-hidden="true"
        />
        찜
      </Button>
    </div>
  );
}
