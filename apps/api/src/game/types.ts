import type { Chess7GameState } from "@chess7/chess-engine";

export type Color = "w" | "b";
export type Role = Color | "spectator";

export interface RatingChange {
  category: string;
  w: { before: number; after: number };
  b: { before: number; after: number };
}

export interface PlayerNetworkState {
  sockets: Set<string>;
  latencyMs: number;
  disconnectedAt: number | null;
}

export interface LiveGameRoom {
  /** Clocks in here are as of `lastMoveAt`. Use `publicState` for what players should see now. */
  state: Chess7GameState;
  whiteId: string | null;
  blackId: string | null;
  whiteGuestId: string | null;
  blackGuestId: string | null;
  isRated: boolean;
  tournamentId: string | null;
  inviteCode: string | null;
  lastMoveAt: number;
  createdAt: number;
  spectators: Set<string>;
  chat: Array<{ id: string; sender: string; text: string; timestamp: string }>;
  drawOfferFrom: Color | null;
  takebackFrom: Color | null;
  rematchFrom: Color | null;
  rematchGameId: string | null;
  ratingChange: RatingChange | null;
  network: Record<Color, PlayerNetworkState>;
  timers: {
    clock?: ReturnType<typeof setTimeout>;
    w?: ReturnType<typeof setTimeout>;
    b?: ReturnType<typeof setTimeout>;
    restore?: ReturnType<typeof setTimeout>;
  };
  /** When White must have played the first move, else the game is aborted. */
  firstMoveDeadline: number | null;
  /** Loaded from the database after a restart and not yet rejoined by a player: clocks are paused. */
  parked: { updatedAt: number } | null;
  dirty: boolean;
  saving: Promise<void> | null;
}
