import type { Board } from "../../lib/types";

export function factoryInstancePlacement(
  board: Board | undefined,
  existing: number,
): { x: number; y: number } {
  const x = Math.max(
    16,
    Math.min(60 + (existing % 2) * 40, Math.max(16, (board?.w ?? 1160) - 1080)),
  );
  const y = 112 + existing * 40;
  return { x, y };
}
