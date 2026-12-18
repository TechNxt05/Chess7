export type BoardThemeId =
  | "velvet_pastel"
  | "dhoni"
  | "space"
  | "cricket"
  | "tech"
  | "ai"
  | "classic"
  | "walnut"
  | "mahogany"
  | "marble"
  | "obsidian"
  | "glass"
  | "sakura"
  | "pixel"
  | "ocean"
  | "sand";

export type PieceStyleId =
  | "cburnett"
  | "real_chaturanga"
  | "royal_3d"
  | "gold_onyx"
  | "neon_cyan"
  | "cosmic_plasma"
  | "emerald_ivory"
  | "retro_contrast";

export type AppThemeId =
  | "velvet_pastel"
  | "chess7_official"
  | "dark"
  | "light"
  | "tech"
  | "space"
  | "cricket"
  | "dhoni"
  | "chess_legends";

export interface AppThemeDef {
  id: AppThemeId;
  name: string;
  tagline: string;
  isLight?: boolean;
  bodyBgClass: string;
  defaultBoardTheme: BoardThemeId;
  defaultPieceStyle: PieceStyleId;
  defaultSound: SoundPackId;
}

export interface LegendPortrait {
  id: string;
  name: string;
  title: string;
  image: string;
  artist: string;
  license: string;
  commonsFile: string;
}

export type SoundPackId = "classic" | "space" | "cricket" | "tech" | "silent";

export interface BoardThemeDef {
  id: BoardThemeId;
  name: string;
  tagline: string;
  badge: string;
  lightSq: string;
  darkSq: string;
  highlightLast: string;
  borderClass: string;
  frameBg: string;
  coordColor: string;
  watermark?: string;
  defaultPieceStyle: PieceStyleId;
  defaultSound: SoundPackId;
}

export const BOARD_THEMES: BoardThemeDef[] = [
  {
    id: "velvet_pastel",
    name: "Velvet Pastel",
    tagline: "Soft Lavender Mist & Dusk Plum • Borderless Tonal Finish",
    badge: "NEW PASTEL",
    lightSq: "#EAE3F8",
    darkSq: "#6E5B8B",
    highlightLast: "rgba(196, 181, 253, 0.45)",
    borderClass: "shadow-2xl shadow-purple-950/50",
    frameBg: "from-[#261f35] via-[#1f192c] to-[#261f35]",
    coordColor: "#DDD6FE",
    defaultPieceStyle: "cburnett",
    defaultSound: "classic",
  },
  {
    id: "dhoni",
    name: "Dhoni (#7 Captain Cool)",
    tagline: "Lion Gold & Royal Navy • #7 Watermark • Helicopter Finish",
    badge: "SIGNATURE #7",
    lightSq: "#FDE047",
    darkSq: "#0A2259",
    highlightLast: "rgba(255, 255, 255, 0.35)",
    borderClass: "ring-4 ring-amber-400/70 shadow-amber-500/25",
    frameBg: "from-[#0A2259] via-[#071942] to-[#CA8A04]/40",
    coordColor: "#FEF08A",
    watermark: "#7",
    defaultPieceStyle: "gold_onyx",
    defaultSound: "cricket",
  },
  {
    id: "space",
    name: "Space (Cosmic Nebula)",
    tagline: "Deep Starfield Indigo & Nebula Violet • Plasma Glow",
    badge: "SIGNATURE",
    lightSq: "#312E81",
    darkSq: "#090D1F",
    highlightLast: "rgba(56, 189, 248, 0.35)",
    borderClass: "ring-2 ring-cyan-400/60 shadow-cyan-500/30",
    frameBg: "from-[#050816] via-[#1E1B4B] to-[#0F172A]",
    coordColor: "#7DD3FC",
    watermark: "✦",
    defaultPieceStyle: "cosmic_plasma",
    defaultSound: "space",
  },
  {
    id: "cricket",
    name: "Cricket (22 Yards Pitch)",
    tagline: "Outfield Turf Green & Golden Clay Pitch • Boundary Glow",
    badge: "SIGNATURE",
    lightSq: "#E5C07B",
    darkSq: "#15803D",
    highlightLast: "rgba(250, 204, 21, 0.4)",
    borderClass: "ring-2 ring-emerald-400/60 shadow-emerald-500/25",
    frameBg: "from-[#14532D] via-[#064E3B] to-[#78350F]/50",
    coordColor: "#BBF7D0",
    watermark: "🏏",
    defaultPieceStyle: "cburnett",
    defaultSound: "cricket",
  },
  {
    id: "tech",
    name: "Tech (Silicon Circuitry)",
    tagline: "PCB Carbon Slate & Circuit Emerald • Monospace Grid",
    badge: "SIGNATURE",
    lightSq: "#065F46",
    darkSq: "#0F172A",
    highlightLast: "rgba(16, 185, 129, 0.38)",
    borderClass: "ring-2 ring-emerald-400/60 shadow-emerald-500/25",
    frameBg: "from-[#020617] via-[#064E3B] to-[#0F172A]",
    coordColor: "#6EE7B7",
    watermark: "</>",
    defaultPieceStyle: "emerald_ivory",
    defaultSound: "tech",
  },
  {
    id: "ai",
    name: "AI (Neural Matrix)",
    tagline: "Neural Navy & Electric Cyan • Holographic Node Pulse",
    badge: "SIGNATURE",
    lightSq: "#0E7490",
    darkSq: "#070B1E",
    highlightLast: "rgba(34, 211, 238, 0.42)",
    borderClass: "ring-2 ring-cyan-300/70 shadow-cyan-400/35",
    frameBg: "from-[#030712] via-[#083344] to-[#1E1B4B]",
    coordColor: "#67E8F9",
    watermark: "AI",
    defaultPieceStyle: "neon_cyan",
    defaultSound: "space",
  },
  {
    id: "classic",
    name: "Tournament Green",
    tagline: "Official FIDE / Lichess green & cream",
    badge: "CLASSIC",
    lightSq: "#EEEED2",
    darkSq: "#769656",
    highlightLast: "rgba(246, 246, 105, 0.55)",
    borderClass: "ring-2 ring-emerald-800/40",
    frameBg: "from-[#0F172A] to-[#1E293B]",
    coordColor: "#E2E8F0",
    defaultPieceStyle: "cburnett",
    defaultSound: "classic",
  },
  {
    id: "walnut",
    name: "Walnut Wood",
    tagline: "Warm championship timber grain",
    badge: "WOOD",
    lightSq: "#F0D9B5",
    darkSq: "#B58863",
    highlightLast: "rgba(255, 215, 0, 0.4)",
    borderClass: "ring-2 ring-amber-800/50",
    frameBg: "from-[#451A03] to-[#78350F]",
    coordColor: "#FDE68A",
    defaultPieceStyle: "cburnett",
    defaultSound: "classic",
  },
  {
    id: "mahogany",
    name: "Royal Mahogany",
    tagline: "Deep burgundy & warm maple",
    badge: "WOOD",
    lightSq: "#F3E5AB",
    darkSq: "#7F1D1D",
    highlightLast: "rgba(251, 191, 36, 0.4)",
    borderClass: "ring-2 ring-rose-900/60",
    frameBg: "from-[#450A0A] to-[#7F1D1D]",
    coordColor: "#FECACA",
    defaultPieceStyle: "gold_onyx",
    defaultSound: "classic",
  },
  {
    id: "marble",
    name: "Italian Marble",
    tagline: "Alabaster white & slate granite",
    badge: "LUXURY",
    lightSq: "#F8FAFC",
    darkSq: "#64748B",
    highlightLast: "rgba(59, 130, 246, 0.35)",
    borderClass: "ring-2 ring-slate-300/60",
    frameBg: "from-[#1E293B] to-[#334155]",
    coordColor: "#CBD5E1",
    defaultPieceStyle: "cburnett",
    defaultSound: "classic",
  },
  {
    id: "obsidian",
    name: "Midnight Obsidian Gold",
    tagline: "Stealth charcoal & brushed gold",
    badge: "LUXURY",
    lightSq: "#78716C",
    darkSq: "#1C1917",
    highlightLast: "rgba(250, 204, 21, 0.35)",
    borderClass: "ring-2 ring-amber-500/60",
    frameBg: "from-[#0C0A09] to-[#292524]",
    coordColor: "#FDE047",
    defaultPieceStyle: "gold_onyx",
    defaultSound: "tech",
  },
  {
    id: "glass",
    name: "Glassmorphism Frosted",
    tagline: "Translucent ice & midnight blue",
    badge: "MODERN",
    lightSq: "#BAE6FD",
    darkSq: "#1E3A8A",
    highlightLast: "rgba(255, 255, 255, 0.45)",
    borderClass: "ring-2 ring-sky-300/60",
    frameBg: "from-[#0F172A] to-[#1E3A8A]",
    coordColor: "#E0F2FE",
    defaultPieceStyle: "neon_cyan",
    defaultSound: "space",
  },
  {
    id: "sakura",
    name: "Sakura Blossom",
    tagline: "Cherry blossom pink & plum",
    badge: "ART",
    lightSq: "#FCE7F3",
    darkSq: "#9D174D",
    highlightLast: "rgba(251, 113, 133, 0.45)",
    borderClass: "ring-2 ring-pink-400/60",
    frameBg: "from-[#500724] to-[#831843]",
    coordColor: "#FBCFE8",
    defaultPieceStyle: "cburnett",
    defaultSound: "classic",
  },
  {
    id: "pixel",
    name: "8-Bit Pixel Retro",
    tagline: "Arcade violet & neon lime",
    badge: "RETRO",
    lightSq: "#D9F99D",
    darkSq: "#4C1D95",
    highlightLast: "rgba(250, 204, 21, 0.5)",
    borderClass: "ring-4 ring-lime-400/70",
    frameBg: "from-[#2E1065] to-[#4C1D95]",
    coordColor: "#BEF264",
    defaultPieceStyle: "retro_contrast",
    defaultSound: "tech",
  },
  {
    id: "ocean",
    name: "Ocean Abyss",
    tagline: "Seafoam aqua & deep trench blue",
    badge: "NATURE",
    lightSq: "#99F6E4",
    darkSq: "#115E59",
    highlightLast: "rgba(45, 212, 191, 0.45)",
    borderClass: "ring-2 ring-teal-400/60",
    frameBg: "from-[#042F2E] to-[#134E4A]",
    coordColor: "#99F6E4",
    defaultPieceStyle: "cburnett",
    defaultSound: "classic",
  },
  {
    id: "sand",
    name: "Desert Sand",
    tagline: "Sahara dune & terracotta",
    badge: "NATURE",
    lightSq: "#FDE68A",
    darkSq: "#B45309",
    highlightLast: "rgba(245, 158, 11, 0.45)",
    borderClass: "ring-2 ring-amber-400/60",
    frameBg: "from-[#451A03] to-[#92400E]",
    coordColor: "#FEF3C7",
    defaultPieceStyle: "cburnett",
    defaultSound: "classic",
  },
];

export const PIECE_STYLES: Array<{ id: PieceStyleId; name: string; filterCss: string }> = [
  { id: "cburnett", name: "Classic Staunton", filterCss: "none" },
  {
    id: "real_chaturanga",
    name: "Real Character 3D (Elephant, Camel, Knight+Horse, King, Queen, Pawn)",
    filterCss: "drop-shadow(0 4px 5px rgba(0,0,0,0.65))",
  },
  {
    id: "royal_3d",
    name: "Royal 3D Sculpted SVG",
    filterCss: "drop-shadow(0 5px 5px rgba(0,0,0,0.6))",
  },
  { id: "gold_onyx", name: "Dhoni Gold & Onyx", filterCss: "sepia(0.35) saturate(1.45) drop-shadow(0 2px 3px rgba(0,0,0,0.65))" },
  { id: "neon_cyan", name: "AI Neon Glow", filterCss: "hue-rotate(175deg) saturate(1.5) drop-shadow(0 0 4px rgba(34,211,238,0.75))" },
  { id: "cosmic_plasma", name: "Cosmic Plasma", filterCss: "hue-rotate(220deg) saturate(1.35) drop-shadow(0 0 4px rgba(167,139,250,0.75))" },
  { id: "emerald_ivory", name: "Tech Emerald", filterCss: "hue-rotate(110deg) saturate(1.25) drop-shadow(0 2px 3px rgba(16,185,129,0.5))" },
  { id: "retro_contrast", name: "Retro High-Contrast", filterCss: "contrast(1.35) saturate(1.4)" },
];

export const APP_THEMES: AppThemeDef[] = [
  {
    id: "velvet_pastel",
    name: "Velvet Pastel",
    tagline: "Borderless dusk plum, soft lavender & pastel mint",
    bodyBgClass: "bg-[#130f1c] text-[#f2eef9]",
    defaultBoardTheme: "velvet_pastel",
    defaultPieceStyle: "cburnett",
    defaultSound: "classic",
  },
  {
    id: "chess7_official",
    name: "Chess7 Official",
    tagline: "Signature Midnight Sapphire & Royal Gold",
    bodyBgClass: "bg-[#080d1a] text-slate-100",
    defaultBoardTheme: "classic",
    defaultPieceStyle: "cburnett",
    defaultSound: "classic",
  },
  {
    id: "dark",
    name: "Pro Obsidian (Dark)",
    tagline: "Tournament broadcast dark slate",
    bodyBgClass: "bg-[#090d16] text-slate-100",
    defaultBoardTheme: "classic",
    defaultPieceStyle: "cburnett",
    defaultSound: "classic",
  },
  {
    id: "light",
    name: "Tournament Ivory (Light)",
    tagline: "Crisp daylight club & study mode",
    isLight: true,
    bodyBgClass: "bg-[#f3efe6] text-slate-900",
    defaultBoardTheme: "classic",
    defaultPieceStyle: "cburnett",
    defaultSound: "classic",
  },
  {
    id: "tech",
    name: "Tech Cybernetic",
    tagline: "Carbon matrix & emerald telemetry",
    bodyBgClass: "bg-[#040d0a] text-emerald-50",
    defaultBoardTheme: "tech",
    defaultPieceStyle: "emerald_ivory",
    defaultSound: "tech",
  },
  {
    id: "space",
    name: "Cosmic Space",
    tagline: "Deep starfield & nebula violet",
    bodyBgClass: "bg-[#06071a] text-indigo-50",
    defaultBoardTheme: "space",
    defaultPieceStyle: "cosmic_plasma",
    defaultSound: "space",
  },
  {
    id: "cricket",
    name: "Cricket Stadium",
    tagline: "22 yards turf green & boundary gold",
    bodyBgClass: "bg-[#061810] text-emerald-50",
    defaultBoardTheme: "cricket",
    defaultPieceStyle: "cburnett",
    defaultSound: "cricket",
  },
  {
    id: "dhoni",
    name: "Dhoni (#7 Captain Cool)",
    tagline: "Royal Navy & Lion Gold • MS Dhoni Tribute",
    bodyBgClass: "bg-[#06112e] text-amber-50",
    defaultBoardTheme: "dhoni",
    defaultPieceStyle: "gold_onyx",
    defaultSound: "cricket",
  },
  {
    id: "chess_legends",
    name: "Chess Legends (Animated)",
    tagline: "Floating 3D pieces + 10 World Champions & Prodigies",
    bodyBgClass: "bg-[#0c0a18] text-amber-50",
    defaultBoardTheme: "walnut",
    defaultPieceStyle: "royal_3d",
    defaultSound: "classic",
  },
];

export const DHONI_TRIBUTE = {
  name: "MS Dhoni (#7)",
  subtitle: "Captain Cool • Helicopter Finish Inspiration",
  image: "/images/dhoni.jpg",
  artist: "Bollywood Hungama",
  license: "CC BY 3.0",
  commonsFile: "File:MS_Dhoni_in_2011.jpg",
};

export const CHESS_LEGENDS_GALLERY: LegendPortrait[] = [
  { id: "anand", name: "Viswanathan Anand", title: "5× World Champion", image: "/images/legends/anand.jpg", artist: "Wolfgang Jekel", license: "CC BY 2.0", commonsFile: "File:Viswanathan_Anand_(2016).jpeg" },
  { id: "carlsen", name: "Magnus Carlsen", title: "5× World Champion", image: "/images/legends/carlsen.jpg", artist: "Frans Peeters", license: "CC BY-SA 2.0", commonsFile: "File:Magnus_Carlsen_in_2023.jpg" },
  { id: "kasparov", name: "Garry Kasparov", title: "13th World Champion", image: "/images/legends/kasparov.jpg", artist: "Lukasz Kobus", license: "CC BY 4.0", commonsFile: "File:Garry_Kasparov_European_Union_2023_(cropped).jpg" },
  { id: "fischer", name: "Bobby Fischer", title: "11th World Champion", image: "/images/legends/fischer.jpg", artist: "Bert Verhoeff for Anefo", license: "CC0", commonsFile: "File:Bobby_Fischer_1972.jpg" },
  { id: "tal", name: "Mikhail Tal", title: "8th World Champion", image: "/images/legends/tal.jpg", artist: "Croes, Rob C. for Anefo", license: "CC BY-SA 3.0 nl", commonsFile: "File:Mikhail_Tal_1982.jpg" },
  { id: "polgar", name: "Judit Polgar", title: "Greatest Female Player", image: "/images/legends/polgar.jpg", artist: "Stefan64", license: "CC BY-SA 3.0", commonsFile: "File:Judit_Polgar_(cropped).jpg" },
  { id: "humpy", name: "Koneru Humpy", title: "2× Women's World Rapid Champion", image: "/images/legends/humpy.jpg", artist: "Seshudak", license: "CC BY-SA 3.0", commonsFile: "File:HumpyKoneru.jpg" },
  { id: "gukesh", name: "Gukesh Dommaraju", title: "18th World Champion", image: "/images/legends/gukesh.jpg", artist: "Frans Peeters", license: "CC BY-SA 2.0", commonsFile: "File:Gukesh_in_2025.jpg" },
  { id: "pragg", name: "R. Praggnanandhaa", title: "Super GM & Prodigy", image: "/images/legends/pragg.jpg", artist: "Frans Peeters", license: "CC BY-SA 2.0", commonsFile: "File:Rameshbabu_Praggnanandhaa_in_2023_(52638384919).jpg" },
  { id: "vaishali", name: "R. Vaishali", title: "Grandmaster", image: "/images/legends/vaishali.jpg", artist: "Frans Peeters", license: "CC BY-SA 2.0", commonsFile: "File:Vaishali_in_2025.jpg" },
];

export function getAppThemeById(id?: string | null): AppThemeDef {
  return APP_THEMES.find((t) => t.id === id) ?? APP_THEMES[0];
}

export function getThemeById(id?: string | null): BoardThemeDef {
  return BOARD_THEMES.find((t) => t.id === id) ?? BOARD_THEMES[0];
}

export function getPieceStyleById(id?: string | null) {
  return PIECE_STYLES.find((p) => p.id === id) ?? PIECE_STYLES[0];
}
