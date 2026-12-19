import { Chess, type Square } from "chess.js";

export type VisionMode = "BLINDFOLD" | "FOG_OF_WAR";
export type BlindfoldDifficulty = "PEEK_OWN" | "FULL_WITH_COORDS" | "FULL_NO_COORDS";

export interface VisionTrainingStats {
  blindfoldGames: number;
  blindfoldWins: number;
  fogGames: number;
  fogWins: number;
  drillsAttempted: number;
  drillsCorrect: number;
  bestDrillStreak: number;
}

export const DEFAULT_VISION_STATS: VisionTrainingStats = {
  blindfoldGames: 0,
  blindfoldWins: 0,
  fogGames: 0,
  fogWins: 0,
  drillsAttempted: 0,
  drillsCorrect: 0,
  bestDrillStreak: 0,
};

export function computeFogVisibility(
  fen: string,
  viewerColor: "w" | "b"
): { visibleSquares: Set<string>; maskedFen: string } {
  const visibleSquares = new Set<string>();
  const chess = new Chess(fen);

  // 1. All squares occupied by viewer's own pieces are always visible
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r]?.[c];
      if (p && p.color === viewerColor) {
        visibleSquares.add(p.square);
      }
    }
  }

  // 2. All squares viewer's pieces can legally move to or capture on
  const parts = fen.split(" ");
  const turnFen = `${parts[0]} ${viewerColor} - - 0 1`;
  try {
    const viewerChess = new Chess(turnFen);
    const moves = viewerChess.moves({ verbose: true });
    for (const m of moves) {
      visibleSquares.add(m.to);
    }
    // Also include castling/en-passant moves if it is currently viewer's turn in real FEN
    if (chess.turn() === viewerColor) {
      for (const m of chess.moves({ verbose: true })) {
        visibleSquares.add(m.to);
      }
    }
  } catch {
    // Fallback to current-turn legal moves if king is in unusual state
    if (chess.turn() === viewerColor) {
      for (const m of chess.moves({ verbose: true })) {
        visibleSquares.add(m.to);
      }
    }
  }

  const maskedFen = maskFenForVisibility(fen, viewerColor, visibleSquares);
  return { visibleSquares, maskedFen };
}

/**
 * Strips hidden opponent pieces from the FEN so neither Chessground DOM nor
 * accessibility labels/client board state leak opponent piece positions.
 */
export function maskFenForVisibility(
  fen: string,
  viewerColor: "w" | "b",
  visibleSquares: Set<string>
): string {
  const parts = fen.split(" ");
  const boardPart = parts[0] ?? "8/8/8/8/8/8/8/8";
  const ranks = boardPart.split("/");

  const maskedRanks = ranks.map((rankStr, rankIdx) => {
    const rankNum = 8 - rankIdx;
    let fileIdx = 0;
    let out = "";
    let emptyRun = 0;

    for (const ch of rankStr) {
      if (ch >= "1" && ch <= "8") {
        emptyRun += Number(ch);
        fileIdx += Number(ch);
      } else {
        const sq = `${String.fromCharCode(97 + fileIdx)}${rankNum}`;
        const isViewerPiece =
          (viewerColor === "w" && ch >= "A" && ch <= "Z") ||
          (viewerColor === "b" && ch >= "a" && ch <= "z");
        const isVisible = isViewerPiece || visibleSquares.has(sq);

        if (isVisible) {
          if (emptyRun > 0) {
            out += String(emptyRun);
            emptyRun = 0;
          }
          out += ch;
        } else {
          emptyRun++;
        }
        fileIdx++;
      }
    }
    if (emptyRun > 0) out += String(emptyRun);
    return out;
  });

  // Neutralize castling & en-passant metadata in the display FEN so hidden info isn't inferred
  return `${maskedRanks.join("/")} ${parts[1] ?? "w"} - - 0 ${parts[5] ?? "1"}`;
}

export function sanToSpokenText(san: string, color: "w" | "b"): string {
  const side = color === "w" ? "White" : "Black";
  if (san === "O-O" || san === "0-0") return `${side} castles kingside`;
  if (san === "O-O-O" || san === "0-0-0") return `${side} castles queenside`;

  const pieceNames: Record<string, string> = {
    N: "Knight",
    B: "Bishop",
    R: "Rook",
    Q: "Queen",
    K: "King",
  };

  let s = san;
  const isMate = s.endsWith("#");
  const isCheck = s.endsWith("+");
  s = s.replace(/[+#]$/, "");

  let promoText = "";
  const promoMatch = s.match(/=([QRBN])$/);
  if (promoMatch?.[1]) {
    promoText = `, promotes to ${pieceNames[promoMatch[1]] ?? promoMatch[1]}`;
    s = s.replace(/=[QRBN]$/, "");
  }

  const isCapture = s.includes("x");
  s = s.replace("x", isCapture ? " takes " : "");

  const first = s[0] ?? "";
  let spoken = "";
  if (pieceNames[first]) {
    spoken = `${pieceNames[first]} ${s.slice(1)}`;
  } else {
    spoken = s;
  }

  const suffix = isMate ? ", checkmate" : isCheck ? ", check" : "";
  return `${side} plays ${spoken.replace(/\s+/g, " ").trim()}${promoText}${suffix}`;
}

export function speakChessMove(san: string, color: "w" | "b", enabled: boolean): void {
  if (!enabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(sanToSpokenText(san, color));
    utter.rate = 1.05;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore speech synthesis errors on unsupported browsers
  }
}

export function isLightSquare(square: Square): boolean {
  const file = square.charCodeAt(0) - 97; // 0..7
  const rank = Number(square[1]) - 1; // 0..7
  return (file + rank) % 2 === 1;
}

export function minKnightMoves(start: Square, target: Square): number {
  if (start === target) return 0;
  const toCoords = (sq: string): [number, number] => [
    sq.charCodeAt(0) - 97,
    Number(sq[1]) - 1,
  ];
  const [sx, sy] = toCoords(start);
  const [tx, ty] = toCoords(target);
  const dirs = [
    [1, 2], [2, 1], [-1, 2], [-2, 1],
    [1, -2], [2, -1], [-1, -2], [-2, -1],
  ];
  const visited = new Set<string>([`${sx},${sy}`]);
  const queue: Array<[number, number, number]> = [[sx, sy, 0]];

  while (queue.length > 0) {
    const [x, y, dist] = queue.shift()!;
    for (const [dx, dy] of dirs) {
      const nx = x + dx!;
      const ny = y + dy!;
      if (nx < 0 || nx > 7 || ny < 0 || ny > 7) continue;
      if (nx === tx && ny === ty) return dist + 1;
      const key = `${nx},${ny}`;
      if (!visited.has(key)) {
        visited.add(key);
        queue.push([nx, ny, dist + 1]);
      }
    }
  }
  return -1;
}

export function randomSquare(): Square {
  const files = "abcdefgh";
  const f = files[Math.floor(Math.random() * 8)]!;
  const r = Math.floor(Math.random() * 8) + 1;
  return `${f}${r}` as Square;
}
