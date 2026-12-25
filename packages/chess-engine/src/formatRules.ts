export type ChessFormatId =
  | "standard"
  | "chess960"
  | "crazyhouse"
  | "kingofthehill"
  | "threecheck"
  | "atomic"
  | "antichess"
  | "horde"
  | "racingkings"
  | "handbrain"
  | "bughouse";

export type GuideTargetArea =
  | "board"
  | "pocket"
  | "brain_picker"
  | "partner_board"
  | "clock"
  | "controls";

export type GuideTriggerEvent =
  | "turn_start"
  | "move_played"
  | "pocket_received"
  | "brain_picked"
  | "capture"
  | "check";

export interface FormatGuideStep {
  id: string;
  title: string;
  body: string;
  targetArea: GuideTargetArea;
  autoAdvanceOn?: GuideTriggerEvent;
}

export interface FormatRulesSpec {
  id: ChessFormatId;
  name: string;
  tagline: string;
  players: "1v1" | "2v2";
  objective: string;
  keyRules: string[];
  edgeCases: string[];
  winConditions: string[];
  drawConditions: string[];
  onboardingSteps: FormatGuideStep[];
}

export const FORMAT_RULES: Record<ChessFormatId, FormatRulesSpec> = {
  standard: {
    id: "standard",
    name: "Standard Chess",
    tagline: "Classic FIDE rules",
    players: "1v1",
    objective: "Checkmate the opponent's King.",
    keyRules: [
      "White moves first; players alternate one move per turn.",
      "Tap or drag a piece to see all legal destination squares.",
      "Castling, en passant, and pawn promotion follow standard FIDE rules.",
    ],
    edgeCases: [
      "Pawns reaching the 8th/1st rank must promote to Q, R, B, or N.",
      "Castling is illegal while in check, through check, or if the King/Rook moved.",
    ],
    winConditions: ["Checkmate", "Opponent resigns", "Opponent runs out of time"],
    drawConditions: [
      "Stalemate",
      "Threefold repetition",
      "50-move rule",
      "Insufficient material",
      "Mutual agreement",
    ],
    onboardingSteps: [
      {
        id: "std-1",
        title: "Select or Drag a Piece",
        body: "Tap any of your pieces to highlight its legal moves, or drag it directly to a target square.",
        targetArea: "board",
        autoAdvanceOn: "move_played",
      },
      {
        id: "std-2",
        title: "Watch Your Clock",
        body: "Your timer runs only on your turn. Increment seconds are added automatically after each move.",
        targetArea: "clock",
      },
      {
        id: "std-3",
        title: "Need Rules Anytime?",
        body: "Tap the ? Rules button in the header anytime during a match to review rules or replay this guide.",
        targetArea: "controls",
      },
    ],
  },

  chess960: {
    id: "chess960",
    name: "Chess960 (Fischer Random)",
    tagline: "960 randomized starting back-rank positions",
    players: "1v1",
    objective: "Checkmate the opponent's King without relying on memorized openings.",
    keyRules: [
      "Back-rank pieces are shuffled identically for White and Black.",
      "Bishops always start on opposite-colored squares, and the King starts between the two Rooks.",
    ],
    edgeCases: [
      "Castling: Drag your King onto your Rook (or 2 squares toward it) — the King always lands on g1/c1 (g8/c8) and the Rook hops to f1/d1 (f8/d8).",
    ],
    winConditions: ["Checkmate", "Opponent resigns", "Opponent flags on time"],
    drawConditions: ["Stalemate", "Threefold repetition", "50-move rule", "Insufficient material"],
    onboardingSteps: [
      {
        id: "960-1",
        title: "Shuffled Back Rank",
        body: "Both sides share the same randomized back rank. Look for undefended pawns right from move 1!",
        targetArea: "board",
        autoAdvanceOn: "move_played",
      },
      {
        id: "960-2",
        title: "960 Castling Rule",
        body: "To castle, move your King onto the Rook (or target castling square). The King lands on g-file (O-O) or c-file (O-O-O).",
        targetArea: "board",
      },
    ],
  },

  crazyhouse: {
    id: "crazyhouse",
    name: "Crazyhouse",
    tagline: "Drop captured pieces back onto the board",
    players: "1v1",
    objective: "Checkmate the opponent using both board moves and reserve drops.",
    keyRules: [
      "Captured opponent pieces switch to your color and enter your reserve pocket.",
      "On your turn, either play a normal move OR drop a piece from your pocket onto an empty square.",
    ],
    edgeCases: [
      "Pawns cannot be dropped on the 1st or 8th rank.",
      "A dropped piece can give check or deliver immediate checkmate!",
      "Captured promoted pieces revert to Pawns in your pocket.",
    ],
    winConditions: ["Checkmate (via move or drop)", "Opponent resigns", "Opponent flags"],
    drawConditions: ["Stalemate", "Threefold repetition", "Insufficient material"],
    onboardingSteps: [
      {
        id: "zh-1",
        title: "Captures Join Your Pocket",
        body: "Whenever you capture an enemy piece, it enters your reserve pocket in your color.",
        targetArea: "board",
        autoAdvanceOn: "capture",
      },
      {
        id: "zh-2",
        title: "Drop From Reserve",
        body: "You have a piece in your pocket! Tap it, then tap any empty square (pawns cannot drop on rank 1 or 8).",
        targetArea: "pocket",
        autoAdvanceOn: "move_played",
      },
    ],
  },

  kingofthehill: {
    id: "kingofthehill",
    name: "King of the Hill",
    tagline: "Bring your King to the center 4 squares to win",
    players: "1v1",
    objective: "Move your King legally onto e4, d4, e5, or d5 — OR deliver checkmate.",
    keyRules: [
      "All standard chess rules apply.",
      "The game ends immediately the moment either King legally steps onto e4, d4, e5, or d5.",
    ],
    edgeCases: [
      "Your King still cannot move into check, even onto a center hill square.",
    ],
    winConditions: ["King reaches e4, d4, e5, or d5", "Checkmate", "Resignation / Flag"],
    drawConditions: ["Stalemate", "Threefold repetition", "Insufficient material"],
    onboardingSteps: [
      {
        id: "koth-1",
        title: "Race for the Hill (e4/d4/e5/d5)",
        body: "Control the center 4 squares! Advancing your King safely to e4, d4, e5, or d5 wins instantly.",
        targetArea: "board",
        autoAdvanceOn: "move_played",
      },
      {
        id: "koth-2",
        title: "Dual Threat",
        body: "You can still win by standard checkmate — or use your pieces to escort your King up the hill.",
        targetArea: "board",
      },
    ],
  },

  threecheck: {
    id: "threecheck",
    name: "Three-Check",
    tagline: "Check your opponent 3 times to win",
    players: "1v1",
    objective: "Deliver 3 legal checks to the opponent's King — OR checkmate.",
    keyRules: [
      "All standard chess rules apply.",
      "Each check increments your check counter; the 3rd check wins immediately.",
    ],
    edgeCases: [
      "A double check (two pieces checking at once) still counts as 1 check.",
    ],
    winConditions: ["Deliver 3 checks", "Checkmate", "Resignation / Flag"],
    drawConditions: ["Stalemate", "Threefold repetition", "Insufficient material"],
    onboardingSteps: [
      {
        id: "3c-1",
        title: "Count to 3 Checks",
        body: "Every check gets you closer to victory! Sacrificing material for fast checks is often winning here.",
        targetArea: "board",
        autoAdvanceOn: "check",
      },
      {
        id: "3c-2",
        title: "Check Counter Active",
        body: "Keep track of checks delivered — 3 checks wins the match immediately, even if down material!",
        targetArea: "controls",
      },
    ],
  },

  atomic: {
    id: "atomic",
    name: "Atomic Chess",
    tagline: "Captures explode all adjacent non-pawn pieces",
    players: "1v1",
    objective: "Explode the opponent's King (via an adjacent capture) or checkmate it.",
    keyRules: [
      "Every capture triggers a 3×3 explosion centered on the capture square.",
      "The capturing piece, captured piece, and all adjacent non-pawn pieces (N, B, R, Q, K) are removed.",
      "Pawns not directly on the capture square survive explosions.",
    ],
    edgeCases: [
      "You CANNOT make a capture that explodes your own King.",
      "Kings may touch each other! When Kings are adjacent, neither can capture the other (it would explode both Kings).",
    ],
    winConditions: ["Opponent's King explodes", "Checkmate", "Resignation / Flag"],
    drawConditions: ["Stalemate", "Threefold repetition"],
    onboardingSteps: [
      {
        id: "atm-1",
        title: "Captures Explode 3×3",
        body: "Any capture destroys the capturing piece, the captured piece, and every adjacent non-pawn piece!",
        targetArea: "board",
        autoAdvanceOn: "capture",
      },
      {
        id: "atm-2",
        title: "Protect Adjacent Squares",
        body: "Never leave a piece next to your King undefended — an enemy capture next to your King blows it up!",
        targetArea: "board",
      },
    ],
  },

  antichess: {
    id: "antichess",
    name: "Antichess (Losing Chess)",
    tagline: "Captures are forced — lose all pieces or get stalemated to win",
    players: "1v1",
    objective: "Lose all of your pieces (including your King) OR have zero legal moves (stalemate).",
    keyRules: [
      "If you have any legal capture, you MUST capture.",
      "The King has no special royal status: it can move into check and can be captured.",
      "Castling is disabled.",
    ],
    edgeCases: [
      "Pawns can also promote to a King!",
      "Getting stalemated is a WIN for the stalemated player.",
    ],
    winConditions: ["Lose all your pieces", "Get stalemated", "Opponent resigns / flags"],
    drawConditions: ["Threefold repetition", "Mutual agreement"],
    onboardingSteps: [
      {
        id: "anti-1",
        title: "Captures Are Mandatory!",
        body: "Whenever a capture is available, only capturing moves are legal. Force your opponent to take your pieces!",
        targetArea: "board",
        autoAdvanceOn: "move_played",
      },
      {
        id: "anti-2",
        title: "The King Can Be Captured",
        body: "There is no check or checkmate in Antichess — treat your King like a normal piece you want to give away.",
        targetArea: "board",
      },
    ],
  },

  horde: {
    id: "horde",
    name: "Horde Chess",
    tagline: "36 White pawns vs a standard Black army",
    players: "1v1",
    objective: "White must checkmate Black; Black must capture every single White piece.",
    keyRules: [
      "White starts with 36 pawns (and no King); Black starts with a standard 16-piece army.",
      "White's 1st-rank pawns can double-push.",
    ],
    edgeCases: [
      "White cannot lose by checkmate (White has no King), only by losing all pieces or flagging.",
    ],
    winConditions: [
      "White wins by checkmating Black",
      "Black wins by capturing all White pieces",
    ],
    drawConditions: ["Stalemate", "Threefold repetition", "50-move rule"],
    onboardingSteps: [
      {
        id: "horde-1",
        title: "Asymmetric Armies",
        body: "White pushes a massive pawn swarm to checkmate; Black tries to break through behind the pawns and wipe them all out.",
        targetArea: "board",
        autoAdvanceOn: "move_played",
      },
    ],
  },

  racingkings: {
    id: "racingkings",
    name: "Racing Kings",
    tagline: "First King to reach the 8th rank wins — no checks allowed",
    players: "1v1",
    objective: "Be the first to move your King onto the 8th rank.",
    keyRules: [
      "Both Kings and pieces start on the 1st and 2nd ranks; there are no pawns.",
      "Checks are strictly ILLEGAL — you cannot give check or leave your King in check.",
    ],
    edgeCases: [
      "If White reaches the 8th rank and Black can also reach the 8th rank on the very next move, the game is a Draw!",
    ],
    winConditions: ["King reaches the 8th rank (without Black tying on the next move)"],
    drawConditions: ["Both Kings reach the 8th rank on the same turn", "Stalemate", "Repetition"],
    onboardingSteps: [
      {
        id: "rk-1",
        title: "Sprint to the 8th Rank",
        body: "Race your King to any square on the top (8th) rank! Remember: neither player is ever allowed to give check.",
        targetArea: "board",
        autoAdvanceOn: "move_played",
      },
    ],
  },

  handbrain: {
    id: "handbrain",
    name: "Hand & Brain (2v2)",
    tagline: "Brain picks the piece type; Hand chooses which piece and where",
    players: "2v2",
    objective: "Coordinate with your teammate to checkmate the opposing team.",
    keyRules: [
      "Each team has a Brain (captain) and a Hand (mover).",
      "On your team's turn, the Brain taps one piece type (Pawn, Knight, Bishop, Rook, Queen, or King).",
      "Only pieces of that type highlight on the Hand's board, and the Hand plays one legal move with that piece.",
      "Role Switch version (friendly rooms): a team's Brain and Hand trade places each time that team has made a set number of moves. Both teams can share one number, or each team can enter its own.",
    ],
    edgeCases: [
      "Castling is a King call — Brain must pick King for the Hand to castle.",
      "Promotion is a Pawn call — Brain picks Pawn and Hand chooses the promotion piece.",
      "Under-10s Auto-Hand: if enabled, when your team clock drops below 10s, the Hand moves freely without waiting for Brain picks.",
      "Role Switch counts only your own team's moves, and the switch happens right after the move that reaches the number.",
    ],
    winConditions: ["Checkmate", "Opposing team resigns", "Opposing team flags"],
    drawConditions: ["Stalemate", "Threefold repetition", "Insufficient material"],
    onboardingSteps: [
      {
        id: "hb-1",
        title: "Claim Your Team Seat",
        body: "Pick Brain (calls the piece type) or Hand (plays the move). Use Fill Bots if you have fewer than 4 players!",
        targetArea: "controls",
        autoAdvanceOn: "turn_start",
      },
      {
        id: "hb-2",
        title: "Brain Selects Piece Type",
        body: "The Brain picks from available piece types below the board. Immobile piece types are disabled automatically.",
        targetArea: "brain_picker",
        autoAdvanceOn: "brain_picked",
      },
      {
        id: "hb-3",
        title: "Hand Plays Highlighted Piece",
        body: "Only the matching pieces are highlighted! Pick which one to move and where to place it.",
        targetArea: "board",
        autoAdvanceOn: "move_played",
      },
    ],
  },

  bughouse: {
    id: "bughouse",
    name: "Bughouse (2v2 Dual-Board)",
    tagline: "Captures transfer to your partner's pocket on the other board",
    players: "2v2",
    objective: "Win on EITHER Board A or Board B to win the entire 2v2 match.",
    keyRules: [
      "Team A plays Board A White + Board B Black; Team B plays Board A Black + Board B White.",
      "Captures you make immediately appear in your partner's reserve pocket (flipped to their color).",
      "On your turn, either play a board move or tap a piece in your pocket to drop it on an empty square.",
    ],
    edgeCases: [
      "Pawns cannot be dropped on rank 1 or rank 8.",
      "Captured promoted pieces (marked ~) transfer to your partner as a Pawn.",
      "A dropped Rook cannot castle; a dropped piece can block check or deliver immediate checkmate.",
    ],
    winConditions: ["Checkmate on either board", "Flag on either board", "Resignation"],
    drawConditions: ["Stalemate/insufficient material on a board"],
    onboardingSteps: [
      {
        id: "bh-1",
        title: "Watch Both Boards",
        body: "Your captures feed your partner's reserve pocket, and their captures feed yours. Checkmate on either board wins!",
        targetArea: "partner_board",
        autoAdvanceOn: "capture",
      },
      {
        id: "bh-2",
        title: "Drop From Your Pocket",
        body: "Tap any piece in your Reserve Pocket, then tap a highlighted empty square to drop it onto your board.",
        targetArea: "pocket",
        autoAdvanceOn: "move_played",
      },
      {
        id: "bh-3",
        title: "Use Team Callouts",
        body: "Use the private 1-tap Team Callouts (e.g. 'Need Knight!') to coordinate captures with your partner.",
        targetArea: "controls",
      },
    ],
  },
};

export const CHESS_LAB_SECTION_INFO: Record<
  string,
  { title: string; summary: string }
> = {
  overview: {
    title: "Chess Lab Overview",
    summary:
      "Inspect live status, hardware tiers, and capabilities of all Chess7 AI engines, human-like models (Maia), and LLM coaches.",
  },
  compare: {
    title: "Multi-Engine Position Comparison",
    summary:
      "Analyze any position simultaneously across Stockfish, Lichess Cloud, Maia, and LLM advisors to compare evaluations and candidate moves.",
  },
  battles: {
    title: "AI vs AI Live Battles",
    summary:
      "Pit different chess engines or Elo-calibrated bots against each other move-by-move with live evaluation swings and broadcast commentary.",
  },
  debate: {
    title: "AI Debate Arena",
    summary:
      "Watch multiple AI architectures submit blind candidate moves, review competing lines, and reconsider their choices in structured rounds.",
  },
  disagreements: {
    title: "Engine Disagreement Explorer",
    summary:
      "Browse critical positions where search engines, neural nets, and human-prediction models strongly disagree on the best continuation.",
  },
  explorer: {
    title: "Position & Opening Explorer",
    summary:
      "Step through any position with master-game frequencies, full-match move probabilities, and multi-engine evaluation.",
  },
  hybrid: {
    title: "Hybrid AI Orchestrator",
    summary:
      "Combine search-engine tactical verification with LLM natural-language explanations and human-style move selection.",
  },
  benchmarks: {
    title: "Engine Benchmarks",
    summary:
      "Measure tactical accuracy, node speed, and puzzle-solving precision across configured Chess7 engines and models.",
  },
  tournaments: {
    title: "AI Engine Tournaments",
    summary:
      "Run and inspect automated round-robin or gauntlet tournaments between different AI engines and personality bots.",
  },
  scenarios: {
    title: "Hypothetical Battle Studio (8×8 to 256×256)",
    summary:
      "Build custom board sizes, fairy armies (Amazon, Archbishop, Chancellor, 4 Queens vs 256 Pawns), and record AI vs AI battles.",
  },
  leaderboard: {
    title: "AI Model Leaderboard",
    summary:
      "Track Elo ratings, win/loss/draw records, and benchmark rankings across all Chess7 AI contenders.",
  },
  settings: {
    title: "Lab Provider & Worker Settings",
    summary:
      "Configure API keys, remote CPU/GPU engine workers, and model availability for your Chess Lab environment.",
  },
  play: {
    title: "Play Lab AI Contenders",
    summary:
      "Challenge experimental Chess Lab engines, neural models, and custom AI personalities directly on the board.",
  },
};

export function getVariantLiveCoachTip(params: {
  formatId: ChessFormatId;
  moveCount: number;
  lastSan?: string;
  inCheck?: boolean;
  checksWhite?: number;
  checksBlack?: number;
}): string | null {
  const { formatId, moveCount, lastSan, inCheck, checksWhite = 0, checksBlack = 0 } = params;
  const isCapture = Boolean(lastSan && lastSan.includes("x"));

  switch (formatId) {
    case "chess960":
      if (moveCount === 0) {
        return "Back-rank pieces have been shuffled! Check undefended pawns, and drag your King onto your Rook to castle.";
      }
      if (lastSan === "O-O" || lastSan === "O-O-O") {
        return "Chess960 castling complete! Your King always lands on g1/c1 (g8/c8) and Rook on f1/d1 (f8/d8).";
      }
      return null;
    case "crazyhouse":
      if (isCapture) {
        return "Captured piece added to your Reserve Pocket! Tap it anytime on your turn to drop it on an empty square.";
      }
      return null;
    case "atomic":
      if (isCapture) {
        return "BOOM! That capture exploded all adjacent non-pawn pieces in a 3×3 radius.";
      }
      if (moveCount === 0) {
        return "Atomic Chess: every capture triggers a 3×3 explosion. Never leave a piece next to your King undefended!";
      }
      return null;
    case "threecheck":
      if (inCheck || lastSan?.includes("+")) {
        const maxChecks = Math.max(checksWhite, checksBlack);
        return `Check! (${maxChecks}/3 checks so far) — reaching 3 checks wins the game immediately!`;
      }
      return null;
    case "kingofthehill":
      if (moveCount === 0) {
        return "King of the Hill: move your King safely to e4, d4, e5, or d5 (or deliver checkmate) to win!";
      }
      return null;
    case "antichess":
      if (moveCount === 0) {
        return "Antichess: captures are mandatory whenever available! Lose all your pieces or get stalemated to win.";
      }
      if (isCapture) {
        return "Forced capture played! Keep forcing your opponent to take your pieces.";
      }
      return null;
    case "horde":
      if (moveCount === 0) {
        return "Horde Chess: White pushes 36 pawns to checkmate Black; Black wins by capturing every single White piece.";
      }
      return null;
    case "racingkings":
      if (moveCount === 0) {
        return "Racing Kings: checks are illegal! Sprint your King to the 8th rank first to win.";
      }
      return null;
    default:
      return null;
  }
}
