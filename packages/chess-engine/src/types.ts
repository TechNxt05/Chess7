export type ChessVariant =
  | "standard"
  | "chess960"
  | "crazyhouse"
  | "kingofthehill"
  | "threecheck"
  | "atomic"
  | "antichess"
  | "horde"
  | "racingkings";

export type Chess7DropRole = "pawn" | "knight" | "bishop" | "rook" | "queen";

export interface Chess7Pockets {
  white: Record<Chess7DropRole, number>;
  black: Record<Chess7DropRole, number>;
}

export type TimeCategory = "BULLET" | "BLITZ" | "RAPID" | "CLASSICAL" | "ARMAGEDDON" | "CORRESPONDENCE";

export interface TimeControlPreset {
  id: string;
  label: string;
  category: TimeCategory;
  baseSeconds: number;
  incrementSeconds: number;
  isArmageddon?: boolean;
}

export const TIME_CONTROL_PRESETS: TimeControlPreset[] = [
  { id: "1+0", label: "1+0 Bullet", category: "BULLET", baseSeconds: 60, incrementSeconds: 0 },
  { id: "1+1", label: "1+1 Bullet", category: "BULLET", baseSeconds: 60, incrementSeconds: 1 },
  { id: "2+1", label: "2+1 Bullet", category: "BULLET", baseSeconds: 120, incrementSeconds: 1 },
  { id: "3+0", label: "3+0 Blitz", category: "BLITZ", baseSeconds: 180, incrementSeconds: 0 },
  { id: "3+2", label: "3+2 Blitz", category: "BLITZ", baseSeconds: 180, incrementSeconds: 2 },
  { id: "5+0", label: "5+0 Blitz", category: "BLITZ", baseSeconds: 300, incrementSeconds: 0 },
  { id: "5+3", label: "5+3 Blitz", category: "BLITZ", baseSeconds: 300, incrementSeconds: 3 },
  { id: "10+0", label: "10+0 Rapid", category: "RAPID", baseSeconds: 600, incrementSeconds: 0 },
  { id: "10+5", label: "10+5 Rapid", category: "RAPID", baseSeconds: 600, incrementSeconds: 5 },
  { id: "15+10", label: "15+10 Rapid", category: "RAPID", baseSeconds: 900, incrementSeconds: 10 },
  { id: "30+0", label: "30+0 Classical", category: "CLASSICAL", baseSeconds: 1800, incrementSeconds: 0 },
  { id: "90+30", label: "90+30 Classical", category: "CLASSICAL", baseSeconds: 5400, incrementSeconds: 30 },
  { id: "armageddon", label: "Armageddon (5m vs 4m)", category: "ARMAGEDDON", baseSeconds: 300, incrementSeconds: 0, isArmageddon: true },
];

export const VARIANT_META: Record<ChessVariant, { label: string; description: string }> = {
  standard: { label: "Standard", description: "Classic FIDE rules" },
  chess960: { label: "Chess960", description: "Fischer Random starting back rank" },
  crazyhouse: { label: "Crazyhouse", description: "Drop captured pieces back onto the board" },
  kingofthehill: { label: "King of the Hill", description: "Bring your King to e4/d4/e5/d5 to win" },
  threecheck: { label: "Three-Check", description: "Check your opponent 3 times to win" },
  atomic: { label: "Atomic", description: "Captures explode all adjacent non-pawn pieces" },
  antichess: { label: "Antichess", description: "Lose all your pieces or get stalemated to win" },
  horde: { label: "Horde", description: "36 White pawns vs standard Black army" },
  racingkings: { label: "Racing Kings", description: "First King to reach the 8th rank wins" },
};

export interface Chess7MoveRecord {
  ply: number;
  moveNumber: number;
  color: "w" | "b";
  from: string;
  to: string;
  uci: string;
  san: string;
  promotion?: string;
  fenAfter: string;
  whiteTimeMs: number;
  blackTimeMs: number;
  timeSpentMs: number;
  isCheck: boolean;
  isCheckmate: boolean;
  tactics?: string[];
  checkmatePattern?: string | null;
}

export interface Chess7GameState {
  id: string;
  variant: ChessVariant;
  whiteName: string;
  blackName: string;
  whiteRating?: number;
  blackRating?: number;
  initialFen: string;
  fen: string;
  pgn: string;
  turn: "w" | "b";
  inCheck: boolean;
  isCheckmate: boolean;
  isDraw: boolean;
  status: "WAITING" | "LIVE" | "COMPLETED" | "ABORTED";
  result: "1-0" | "0-1" | "1/2-1/2" | "*";
  resultReason: string | null;
  baseSeconds: number;
  incrementSeconds: number;
  isArmageddon?: boolean;
  liveAnalysisEnabled?: boolean;
  allowTakeback?: boolean;
  whiteTimeMs: number;
  blackTimeMs: number;
  openingEco?: string | null;
  openingName?: string | null;
  endgameName?: string | null;
  checkmatePattern?: string | null;
  gamePhase: "OPENING" | "MIDDLEGAME" | "ENDGAME";
  moves: Chess7MoveRecord[];
}
