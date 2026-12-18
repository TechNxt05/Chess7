export interface MobileBoardTheme {
  id: string;
  name: string;
  lightSq: string;
  darkSq: string;
  highlightLast: string;
  coordColor: string;
}

export const MOBILE_BOARD_THEMES: MobileBoardTheme[] = [
  { id: "classic", name: "Tournament Green", lightSq: "#EEEED2", darkSq: "#769656", highlightLast: "rgba(246, 246, 105, 0.55)", coordColor: "#1E293B" },
  { id: "dhoni", name: "Dhoni (#7)", lightSq: "#FDE047", darkSq: "#0A2259", highlightLast: "rgba(255, 255, 255, 0.35)", coordColor: "#FEF08A" },
  { id: "space", name: "Space", lightSq: "#312E81", darkSq: "#090D1F", highlightLast: "rgba(56, 189, 248, 0.35)", coordColor: "#7DD3FC" },
  { id: "cricket", name: "Cricket", lightSq: "#E5C07B", darkSq: "#14532D", highlightLast: "rgba(250, 204, 21, 0.45)", coordColor: "#FEF08A" },
  { id: "tech", name: "Tech", lightSq: "#115E59", darkSq: "#042F2E", highlightLast: "rgba(16, 185, 129, 0.4)", coordColor: "#6EE7B7" },
  { id: "ai", name: "AI Matrix", lightSq: "#0EA5E9", darkSq: "#0F172A", highlightLast: "rgba(34, 211, 238, 0.4)", coordColor: "#BAE6FD" },
  { id: "walnut", name: "Royal Walnut", lightSq: "#E7CFA0", darkSq: "#7C4D2B", highlightLast: "rgba(245, 158, 11, 0.45)", coordColor: "#FEF3C7" },
  { id: "mahogany", name: "Mahogany", lightSq: "#E6C7A8", darkSq: "#5C2618", highlightLast: "rgba(251, 146, 60, 0.45)", coordColor: "#FED7AA" },
  { id: "marble", name: "Emerald Marble", lightSq: "#E2E8F0", darkSq: "#1E4E45", highlightLast: "rgba(52, 211, 153, 0.4)", coordColor: "#D1FAE5" },
  { id: "obsidian", name: "Midnight Obsidian", lightSq: "#475569", darkSq: "#0F172A", highlightLast: "rgba(148, 163, 184, 0.4)", coordColor: "#CBD5E1" },
  { id: "glass", name: "Frosted Glass", lightSq: "#DBEAFE", darkSq: "#3B82F6", highlightLast: "rgba(96, 165, 250, 0.45)", coordColor: "#EFF6FF" },
  { id: "sakura", name: "Sakura", lightSq: "#FCE7F3", darkSq: "#9D174D", highlightLast: "rgba(251, 113, 133, 0.45)", coordColor: "#FBCFE8" },
  { id: "pixel", name: "8-Bit Pixel", lightSq: "#D9F99D", darkSq: "#4C1D95", highlightLast: "rgba(250, 204, 21, 0.5)", coordColor: "#BEF264" },
  { id: "ocean", name: "Ocean Abyss", lightSq: "#99F6E4", darkSq: "#115E59", highlightLast: "rgba(45, 212, 191, 0.45)", coordColor: "#99F6E4" },
  { id: "sand", name: "Desert Sand", lightSq: "#FDE68A", darkSq: "#B45309", highlightLast: "rgba(245, 158, 11, 0.45)", coordColor: "#FEF3C7" },
];

export function getMobileBoardTheme(id?: string | null): MobileBoardTheme {
  return MOBILE_BOARD_THEMES.find((t) => t.id === id) ?? MOBILE_BOARD_THEMES[0];
}
