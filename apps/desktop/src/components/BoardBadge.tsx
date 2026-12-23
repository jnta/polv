import { normalizeBoardColor, normalizeBoardIcon } from "../lib/boardAppearance";
import type { Board } from "../lib/types";
import { Icon } from "./Icon";

const ICON_SIZE = {
  xs: 11,
  sm: 13,
  md: 18,
  lg: 22,
} as const;

export type BoardBadgeSize = keyof typeof ICON_SIZE;

export function BoardBadge({
  board,
  size = "md",
  className,
}: {
  board: Pick<Board, "color" | "letter" | "icon" | "name">;
  size?: BoardBadgeSize;
  className?: string;
}) {
  const color = normalizeBoardColor(board.color);
  const icon = normalizeBoardIcon(board.icon);
  return (
    <span
      className={`boardBadge boardBadge-${size} ${color}${className ? ` ${className}` : ""}`}
      data-board-color={color}
      data-board-icon={icon ?? "letter"}
      aria-hidden="true"
    >
      {icon ? (
        <Icon name={icon} size={ICON_SIZE[size]} />
      ) : (
        <span>{board.letter || board.name.charAt(0).toUpperCase() || "B"}</span>
      )}
    </span>
  );
}
