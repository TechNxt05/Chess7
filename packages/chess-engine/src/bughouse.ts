import { Crazyhouse } from "chessops/variant";
import { parseFen, makeFen } from "chessops/fen";
import { makeSan } from "chessops/san";
import { chessgroundDests } from "chessops/compat";
import { isDrop, isNormal, makeSquare, parseSquare, parseUci, squareFile, type Color, type Role } from "chessops";

export type BughouseBoardId = "A" | "B";
export type BughouseSeatKey = "aWhite" | "aBlack" | "bBlack" | "bWhite";
export type BughouseDropRole = "pawn" | "knight" | "bishop" | "rook" | "queen";

export interface BughousePockets {
  white: Record<BughouseDropRole, number>;
  black: Record<BughouseDropRole, number>;
}

export interface BughouseBoardState {
  fen: string;
  turn: "w" | "b";
  inCheck: boolean;
  isCheckmate: boolean;
  isDraw: boolean;
  pockets: BughousePockets;
  lastMove: [string, string] | null;
}

export interface BughouseLegalMoves {
  dests: Map<string, string[]>;
  dropDests: Record<BughouseDropRole, string[]>;
}

const DROP_ROLES: BughouseDropRole[] = ["pawn", "knight", "bishop", "rook", "queen"];

const ROLE_TO_UCI_DROP: Record<BughouseDropRole, string> = {
  pawn: "P",
  knight: "N",
  bishop: "B",
  rook: "R",
  queen: "Q",
};

function emptySidePocket(): Record<BughouseDropRole, number> {
  return { pawn: 0, knight: 0, bishop: 0, rook: 0, queen: 0 };
}

export function extractPocketsFromFen(fen: string): BughousePockets {
  const pos = Crazyhouse.fromSetup(parseFen(fen).unwrap()).unwrap();
  const pockets: BughousePockets = {
    white: emptySidePocket(),
    black: emptySidePocket(),
  };
  if (pos.pockets) {
    for (const r of DROP_ROLES) {
      pockets.white[r] = pos.pockets.white[r] ?? 0;
      pockets.black[r] = pos.pockets.black[r] ?? 0;
    }
  }
  return pockets;
}

export function createInitialBughouseBoard(): BughouseBoardState {
  const pos = Crazyhouse.default();
  const fen = makeFen(pos.toSetup());
  return {
    fen,
    turn: "w",
    inCheck: false,
    isCheckmate: false,
    isDraw: false,
    pockets: extractPocketsFromFen(fen),
    lastMove: null,
  };
}

export function getBughouseLegalMoves(fen: string): BughouseLegalMoves {
  const pos = Crazyhouse.fromSetup(parseFen(fen).unwrap()).unwrap();
  const dests = chessgroundDests(pos);
  const dropDests: Record<BughouseDropRole, string[]> = {
    pawn: [],
    knight: [],
    bishop: [],
    rook: [],
    queen: [],
  };

  const turnColor: Color = pos.turn;
  const sideCount = pos.pockets?.[turnColor];

  for (const role of DROP_ROLES) {
    if (!sideCount || (sideCount[role] ?? 0) <= 0) continue;
    const squares: string[] = [];
    for (let sq = 0; sq < 64; sq++) {
      const move = { role: role as Role, to: sq };
      if (pos.isLegal(move)) {
        squares.push(makeSquare(sq));
      }
    }
    dropDests[role] = squares;
  }

  return { dests, dropDests };
}

export function applyBughouseMove(params: {
  sourceFen: string;
  partnerFen: string;
  move:
    | { kind: "normal"; from: string; to: string; promotion?: "q" | "r" | "b" | "n" }
    | { kind: "drop"; role: BughouseDropRole; to: string };
}): {
  sourceBoard: BughouseBoardState;
  partnerBoard: BughouseBoardState;
  san: string;
  transferredRole: BughouseDropRole | null;
  lastMove: [string, string];
} | null {
  const sourcePos = Crazyhouse.fromSetup(parseFen(params.sourceFen).unwrap()).unwrap();
  const partnerPos = Crazyhouse.fromSetup(parseFen(params.partnerFen).unwrap()).unwrap();
  const moverColor: Color = sourcePos.turn;

  let uci: string;
  if (params.move.kind === "drop") {
    uci = `${ROLE_TO_UCI_DROP[params.move.role]}@${params.move.to}`;
  } else {
    // Bots and older clients always send a promotion piece; ignore it unless a pawn promotes.
    const from = parseSquare(params.move.from);
    const promotes =
      from !== undefined &&
      sourcePos.board.get(from)?.role === "pawn" &&
      /[18]$/.test(params.move.to);
    uci = `${params.move.from}${params.move.to}${promotes ? params.move.promotion ?? "q" : ""}`;
  }

  const parsed = parseUci(uci);
  if (!parsed || !sourcePos.isLegal(parsed)) return null;

  // Detect capture & promoted-pawn status before playing the move
  let transferredRole: BughouseDropRole | null = null;
  if (isNormal(parsed)) {
    const targetPiece = sourcePos.board.get(parsed.to);
    // Castling can be sent as "king takes own rook": that is not a capture.
    if (targetPiece && targetPiece.color !== moverColor && targetPiece.role !== "king") {
      const wasPromoted = sourcePos.board.promoted.has(parsed.to);
      transferredRole = wasPromoted ? "pawn" : (targetPiece.role as BughouseDropRole);
    } else if (
      !targetPiece &&
      sourcePos.board.get(parsed.from)?.role === "pawn" &&
      squareFile(parsed.from) !== squareFile(parsed.to)
    ) {
      // En passant capture
      transferredRole = "pawn";
    }
  }

  const san = makeSan(sourcePos, parsed);
  sourcePos.play(parsed);

  // In Crazyhouse, sourcePos.play() adds the captured piece to sourcePos.pockets[moverColor].
  // In Bughouse, remove it from sourcePos and transfer it to the partner's opposite-color pocket!
  if (transferredRole) {
    if (sourcePos.pockets && sourcePos.pockets[moverColor][transferredRole] > 0) {
      sourcePos.pockets[moverColor][transferredRole] -= 1;
    }
    if (partnerPos.pockets) {
      const partnerColor: Color = moverColor === "white" ? "black" : "white";
      partnerPos.pockets[partnerColor][transferredRole] =
        (partnerPos.pockets[partnerColor][transferredRole] ?? 0) + 1;
    }
  }

  const nextSourceFen = makeFen(sourcePos.toSetup());
  const nextPartnerFen = makeFen(partnerPos.toSetup());
  const lastMove: [string, string] = isDrop(parsed)
    ? [params.move.kind === "drop" ? params.move.to : makeSquare(parsed.to), makeSquare(parsed.to)]
    : [makeSquare(parsed.from), makeSquare(parsed.to)];

  return {
    sourceBoard: {
      fen: nextSourceFen,
      turn: sourcePos.turn === "white" ? "w" : "b",
      inCheck: sourcePos.isCheck(),
      isCheckmate: sourcePos.isCheckmate(),
      isDraw: sourcePos.isStalemate() || sourcePos.isInsufficientMaterial(),
      pockets: extractPocketsFromFen(nextSourceFen),
      lastMove,
    },
    partnerBoard: {
      fen: nextPartnerFen,
      turn: partnerPos.turn === "white" ? "w" : "b",
      inCheck: partnerPos.isCheck(),
      isCheckmate: partnerPos.isCheckmate(),
      isDraw: partnerPos.isStalemate() || partnerPos.isInsufficientMaterial(),
      pockets: extractPocketsFromFen(nextPartnerFen),
      lastMove: null,
    },
    san,
    transferredRole,
    lastMove,
  };
}
