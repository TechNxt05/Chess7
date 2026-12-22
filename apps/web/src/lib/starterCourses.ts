export interface StarterCourse {
  id: string;
  name: string;
  side: "w" | "b";
  eco: string;
  level: string;
  summary: string;
  pgn: string;
  notesByPly: Record<number, string>;
}

export const STARTER_OPENING_COURSES: StarterCourse[] = [
  {
    id: "course-italian-giuoco",
    name: "Italian Game: Giuoco Piano",
    side: "w",
    eco: "C50",
    level: "Club / Intermediate",
    summary: "Classical center control with Bc4, c3, and d4 buildup against f7.",
    pgn: "1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d3 d6 6. O-O O-O 7. Re1 a6 8. a4",
    notesByPly: {
      1: "Claim central space and open diagonals for the queen and light-squared bishop.",
      3: "Develop with tempo, attacking Black's e5 pawn.",
      5: "Point the bishop directly at the vulnerable f7 square.",
      7: "Prepare d4 while giving the c4-bishop a retreat square on b3/c2.",
      9: "Solidify e4 first; White keeps flexibility for d4 or Nbd2-f1-g3.",
      11: "Get the king to safety and connect the rook to the e-file.",
      13: "Overprotect e4 and clear f1 for the knight maneuver.",
      15: "Prevent Black's ...b5 expansion and preserve the Italian bishop.",
    },
  },
  {
    id: "course-ruy-morphy",
    name: "Ruy Lopez: Morphy Defense",
    side: "w",
    eco: "C78",
    level: "Intermediate / Advanced",
    summary: "Long-term central pressure with Bb5, O-O, Re1, and c3-d4.",
    pgn: "1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3",
    notesByPly: {
      1: "Standard king's pawn central claim.",
      3: "Attack e5 and prepare kingside castling.",
      5: "Pressure the c6 defender of e5.",
      7: "Maintain the Spanish bishop pin/pressure after ...a6.",
      9: "Castle early before committing the center.",
      11: "Defend e4 indirectly and prepare c3 + d4.",
      13: "Retreat to the b3 diagonal targeting f7.",
      15: "Carve out b2 for the bishop and support the d4 central break.",
    },
  },
  {
    id: "course-qgd-main",
    name: "Queen's Gambit Declined (White)",
    side: "w",
    eco: "D37",
    level: "All Levels",
    summary: "Rock-solid central space advantage with Bg5, e3, and cxd5 minority pressure.",
    pgn: "1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. cxd5 exd5 5. Bg5 Be7 6. e3 O-O 7. Bd3 c6 8. Qc2",
    notesByPly: {
      1: "Control e5 and c5 with a protected central pawn.",
      3: "Challenge Black's d5 pawn from the flank.",
      5: "Increase pressure on d5 and control e4.",
      7: "Fix the Carlsbad pawn structure for a queenside minority attack.",
      9: "Pin the f6 knight and challenge Black's kingside.",
      11: "Open the f1-bishop and reinforce d4.",
      13: "Aim directly at h7 and control e4.",
      15: "Connect rooks and keep an eye on h7.",
    },
  },
  {
    id: "course-sicilian-najdorf",
    name: "Sicilian Najdorf (Black)",
    side: "b",
    eco: "B90",
    level: "Advanced",
    summary: "Dynamic counterattacking setup with ...a6, ...e5, and queenside play.",
    pgn: "1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be3 e5 7. Nb3 Be6 8. f3",
    notesByPly: {
      2: "Fight asymmetrically for d4 from the flank.",
      4: "Control e5 and prepare ...Nf6.",
      6: "Trade a flank pawn for a center pawn.",
      8: "Develop with tempo against e4.",
      10: "The hallmark Najdorf move: stop Bb5+ and prepare ...b5/...e5.",
      12: "Grab central space and kick White's centralized knight.",
      14: "Develop cleanly and cover d5.",
    },
  },
  {
    id: "course-caro-kann",
    name: "Caro-Kann Classical (Black)",
    side: "b",
    eco: "B18",
    level: "Club / Intermediate",
    summary: "Solid pawn structure with ...c6, ...d5, and active light-squared bishop on f5.",
    pgn: "1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Bf5 5. Ng3 Bg6 6. h4 h6 7. Nf3 Nd7",
    notesByPly: {
      2: "Prepare ...d5 without blocking the c8-bishop.",
      4: "Strike the center immediately.",
      6: "Open the diagonal for the c8-bishop.",
      8: "Develop the bishop outside the pawn chain before playing ...e6.",
      10: "Retreat safely while keeping control of the h7-b1 diagonal.",
      12: "Create the h7 escape square for the bishop.",
      14: "Prevent Ne5 and prepare ...Ngf6.",
    },
  },
  {
    id: "course-kid-mar-del-plata",
    name: "King's Indian Defense (Black)",
    side: "b",
    eco: "E97",
    level: "Intermediate / Advanced",
    summary: "Hypermodern counterattack targeting White's kingside with ...e5 and ...f5.",
    pgn: "1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. Nf3 O-O 6. Be2 e5 7. O-O Nc6 8. d5 Ne7",
    notesByPly: {
      2: "Stop e4 initially and keep maximum flexibility.",
      4: "Fianchetto the dark-squared bishop on the long diagonal.",
      6: "Complete the kingside fianchetto.",
      8: "Restrain e5 and prepare ...e5.",
      10: "Castle before striking the center.",
      12: "Challenge White's broad pawn center.",
      14: "Increase pressure on d4 to force White to close or trade.",
      16: "Reroute the knight toward g6 to fuel the ...f5 kingside storm.",
    },
  },
];

export interface PositionBookmark {
  id: string;
  label: string;
  fen: string;
  createdAt: string;
}

const BOOKMARKS_KEY = "chess7_position_bookmarks_v1";

export function loadPositionBookmarks(): PositionBookmark[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(BOOKMARKS_KEY);
    return raw ? (JSON.parse(raw) as PositionBookmark[]) : [];
  } catch {
    return [];
  }
}

export function savePositionBookmark(label: string, fen: string): PositionBookmark[] {
  const existing = loadPositionBookmarks();
  const next: PositionBookmark[] = [
    {
      id: `bm_${Date.now()}`,
      label: label.trim() || "Saved Tabiya",
      fen,
      createdAt: new Date().toISOString(),
    },
    ...existing.filter((b) => b.fen !== fen),
  ].slice(0, 24);
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  return next;
}

export function removePositionBookmark(id: string): PositionBookmark[] {
  const next = loadPositionBookmarks().filter((b) => b.id !== id);
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  return next;
}
