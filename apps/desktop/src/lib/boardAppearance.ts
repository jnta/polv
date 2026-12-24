import type { MessageKey } from "../i18n/ptBR";

export const BOARD_COLORS = [
  { id: "mauve", labelKey: "board.color.mauve" },
  { id: "lavender", labelKey: "board.color.lavender" },
  { id: "orange", labelKey: "board.color.orange" },
  { id: "plum", labelKey: "board.color.plum" },
  { id: "forest", labelKey: "board.color.forest" },
  { id: "berry", labelKey: "board.color.berry" },
  { id: "sand", labelKey: "board.color.sand" },
] as const satisfies ReadonlyArray<{ id: string; labelKey: MessageKey }>;

export type BoardColor = (typeof BOARD_COLORS)[number]["id"];

export const BOARD_ICONS = [
  { id: "layers", labelKey: "board.icon.layers" },
  { id: "folder", labelKey: "board.icon.folder" },
  { id: "book", labelKey: "board.icon.book" },
  { id: "note", labelKey: "board.icon.note" },
  { id: "checkSquare", labelKey: "board.icon.checkSquare" },
  { id: "sparkle", labelKey: "board.icon.sparkle" },
  { id: "context", labelKey: "board.icon.context" },
  { id: "flag", labelKey: "board.icon.flag" },
  { id: "activity", labelKey: "board.icon.activity" },
  { id: "kanban", labelKey: "board.icon.kanban" },
  { id: "listCheck", labelKey: "board.icon.listCheck" },
  { id: "shield", labelKey: "board.icon.shield" },
  { id: "paw", labelKey: "board.icon.paw" },
  { id: "heart", labelKey: "board.icon.heart" },
  { id: "cart", labelKey: "board.icon.cart" },
  { id: "code", labelKey: "board.icon.code" },
  { id: "rocket", labelKey: "board.icon.rocket" },
  { id: "briefcase", labelKey: "board.icon.briefcase" },
  { id: "home", labelKey: "board.icon.home" },
  { id: "utensils", labelKey: "board.icon.utensils" },
  { id: "dumbbell", labelKey: "board.icon.dumbbell" },
  { id: "graduationCap", labelKey: "board.icon.graduationCap" },
  { id: "camera", labelKey: "board.icon.camera" },
  { id: "leaf", labelKey: "board.icon.leaf" },
] as const satisfies ReadonlyArray<{ id: string; labelKey: MessageKey }>;

export type BoardIcon = (typeof BOARD_ICONS)[number]["id"];

export const DEFAULT_BOARD_COLOR: BoardColor = "mauve";
export const DEFAULT_BOARD_ICON: BoardIcon = "layers";

export function normalizeBoardColor(color: string | undefined | null): BoardColor {
  const found = BOARD_COLORS.find((item) => item.id === color);
  return found ? found.id : DEFAULT_BOARD_COLOR;
}

export function normalizeBoardIcon(icon: string | undefined | null): BoardIcon | null {
  const found = BOARD_ICONS.find((item) => item.id === icon);
  return found ? found.id : null;
}

export function nextBoardColor(existingCount: number): BoardColor {
  return BOARD_COLORS[existingCount % BOARD_COLORS.length].id;
}
