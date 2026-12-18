export interface OpeningStep {
  uci: string;
  san: string;
  tip: string;
}

export interface PracticeOpening {
  id: string;
  eco: string;
  name: string;
  recommendedFor: "w" | "b";
  description: string;
  steps: OpeningStep[];
}

export interface PracticeScenario {
  id: string;
  category: "MIDDLEGAME" | "ENDGAME";
  title: string;
  themeTag: string;
  fen: string;
  playerColor: "w" | "b";
  goal: string;
}

export const PRACTICE_OPENINGS: PracticeOpening[] = [
  {
    id: "ruy-lopez",
    eco: "C60",
    name: "Ruy Lopez (Spanish Game)",
    recommendedFor: "w",
    description: "Classic 1.e4 e5 opening pressuring Black's e5 pawn via Bb5.",
    steps: [
      { uci: "e2e4", san: "e4", tip: "Control the center and open lines for Queen & Bishop." },
      { uci: "e7e5", san: "e5", tip: "Black mirrors central control." },
      { uci: "g1f3", san: "Nf3", tip: "Develop the knight and attack e5." },
      { uci: "b8c6", san: "Nc6", tip: "Black defends e5 naturally." },
      { uci: "f1b5", san: "Bb5", tip: "The Ruy Lopez! Pin/pressure the defender of e5." },
      { uci: "a7a6", san: "a6", tip: "Morphy Defense: challenge the bishop immediately." },
      { uci: "b5a4", san: "Ba4", tip: "Keep the bishop on the active a4-e8 diagonal." },
      { uci: "g8f6", san: "Nf6", tip: "Develop and counter-attack e4." },
      { uci: "e1g1", san: "O-O", tip: "Castle early and prepare Re1." },
    ],
  },
  {
    id: "italian-game",
    eco: "C50",
    name: "Italian Game (Giuoco Piano)",
    recommendedFor: "w",
    description: "Target the weak f7 square with Bc4 and rapid central play.",
    steps: [
      { uci: "e2e4", san: "e4", tip: "Claim central space." },
      { uci: "e7e5", san: "e5", tip: "Symmetric response." },
      { uci: "g1f3", san: "Nf3", tip: "Attack e5." },
      { uci: "b8c6", san: "Nc6", tip: "Defend e5." },
      { uci: "f1c4", san: "Bc4", tip: "Aim directly at Black's vulnerable f7 pawn." },
      { uci: "f8c5", san: "Bc5", tip: "Giuoco Piano — Black mirrors development." },
      { uci: "c2c3", san: "c3", tip: "Prepare d4 to build a strong pawn center." },
      { uci: "g8f6", san: "Nf6", tip: "Attack e4." },
      { uci: "d2d4", san: "d4", tip: "Strike in the center with tempo!" },
    ],
  },
  {
    id: "queens-gambit",
    eco: "D06",
    name: "Queen's Gambit",
    recommendedFor: "w",
    description: "Offer the c4 pawn to seize central space with d4 and Nc3.",
    steps: [
      { uci: "d2d4", san: "d4", tip: "Occupy the center with the queen's pawn." },
      { uci: "d7d5", san: "d5", tip: "Black contests d4." },
      { uci: "c2c4", san: "c4", tip: "Queen's Gambit! Challenge Black's d5 pawn." },
      { uci: "e7e6", san: "e6", tip: "Queen's Gambit Declined — solid defense of d5." },
      { uci: "b1c3", san: "Nc3", tip: "Increase pressure on d5 and control e4." },
      { uci: "g8f6", san: "Nf6", tip: "Develop and reinforce d5." },
      { uci: "c1g5", san: "Bg5", tip: "Pin the knight on f6!" },
    ],
  },
  {
    id: "london-system",
    eco: "D02",
    name: "London System",
    recommendedFor: "w",
    description: "Universal, rock-solid d4 + Bf4 + e3 pyramid for White.",
    steps: [
      { uci: "d2d4", san: "d4", tip: "Claim the d4 square." },
      { uci: "d7d5", san: "d5", tip: "Black occupies d5." },
      { uci: "c1f4", san: "Bf4", tip: "Develop the dark-squared bishop before playing e3!" },
      { uci: "g8f6", san: "Nf6", tip: "Black develops." },
      { uci: "e2e3", san: "e3", tip: "Support d4 and open the f1 bishop." },
      { uci: "e7e6", san: "e6", tip: "Solid pawn chain." },
      { uci: "g1f3", san: "Nf3", tip: "Control e5." },
      { uci: "f8d6", san: "Bd6", tip: "Challenge the London bishop." },
      { uci: "f4g3", san: "Bg3", tip: "Drop back to g3 so hxg3 opens the h-file if traded!" },
    ],
  },
  {
    id: "sicilian-najdorf",
    eco: "B90",
    name: "Sicilian Najdorf",
    recommendedFor: "b",
    description: "Fighting asymmetric counter-attacking defense for Black against 1.e4.",
    steps: [
      { uci: "e2e4", san: "e4", tip: "White opens e4." },
      { uci: "c7c5", san: "c5", tip: "Sicilian Defense! Fight for d4 asymmetrically." },
      { uci: "g1f3", san: "Nf3", tip: "White prepares d4." },
      { uci: "d7d6", san: "d6", tip: "Control e5 and open the c8 bishop." },
      { uci: "d2d4", san: "d4", tip: "White opens the center." },
      { uci: "c5d4", san: "cxd4", tip: "Trade a wing pawn for a central pawn!" },
      { uci: "f3d4", san: "Nxd4", tip: "White recaptures." },
      { uci: "g8f6", san: "Nf6", tip: "Attack e4 immediately." },
      { uci: "b1c3", san: "Nc3", tip: "White defends e4." },
      { uci: "a7a6", san: "a6", tip: "The Najdorf! Stop Bb5+ and prepare ...e5 or ...b5." },
    ],
  },
  {
    id: "caro-kann",
    eco: "B12",
    name: "Caro-Kann Defense",
    recommendedFor: "b",
    description: "Solid, tactical defense for Black preparing ...d5 with c6.",
    steps: [
      { uci: "e2e4", san: "e4", tip: "White opens e4." },
      { uci: "c7c6", san: "c6", tip: "Prepare ...d5 without blocking the c8 bishop." },
      { uci: "d2d4", san: "d4", tip: "White builds a full center." },
      { uci: "d7d5", san: "d5", tip: "Strike at e4 immediately!" },
      { uci: "b1c3", san: "Nc3", tip: "White defends e4." },
      { uci: "d5e4", san: "dxe4", tip: "Open the position." },
      { uci: "c3e4", san: "Nxe4", tip: "White recaptures." },
      { uci: "c8f5", san: "Bf5", tip: "Develop the bishop outside the pawn chain with tempo!" },
    ],
  },
  {
    id: "kings-indian",
    eco: "E60",
    name: "King's Indian Defense",
    recommendedFor: "b",
    description: "Hypermodern counter-attacking defense against 1.d4.",
    steps: [
      { uci: "d2d4", san: "d4", tip: "White opens d4." },
      { uci: "g8f6", san: "Nf6", tip: "Prevent 2.e4 and stay flexible." },
      { uci: "c2c4", san: "c4", tip: "White takes queenside space." },
      { uci: "g7g6", san: "g6", tip: "Prepare the fianchetto on g7." },
      { uci: "b1c3", san: "Nc3", tip: "White develops." },
      { uci: "f8g7", san: "Bg7", tip: "Dragon bishop aims across the center!" },
      { uci: "e2e4", san: "e4", tip: "White claims the center." },
      { uci: "d7d6", san: "d6", tip: "Control e5 and prepare ...e5 break." },
      { uci: "g1f3", san: "Nf3", tip: "White develops." },
      { uci: "e8g8", san: "O-O", tip: "Castle safely before launching ...e5." },
    ],
  },
  {
    id: "kings-gambit",
    eco: "C30",
    name: "King's Gambit",
    recommendedFor: "w",
    description: "Romantic sacrificial attack opening the f-file with 2.f4.",
    steps: [
      { uci: "e2e4", san: "e4", tip: "Claim the center." },
      { uci: "e7e5", san: "e5", tip: "Black mirrors." },
      { uci: "f2f4", san: "f4", tip: "King's Gambit! Lure Black's e5 pawn away." },
      { uci: "e5f4", san: "exf4", tip: "King's Gambit Accepted." },
      { uci: "g1f3", san: "Nf3", tip: "Stop ...Qh4+ and develop." },
      { uci: "g7g5", san: "g5", tip: "Black tries to hold f4." },
      { uci: "f1c4", san: "Bc4", tip: "Aim at f7 and prepare castling!" },
    ],
  },
];

export const PRACTICE_SCENARIOS: PracticeScenario[] = [
  // MIDDLEGAME SITUATIONS
  {
    id: "greek-gift",
    category: "MIDDLEGAME",
    title: "Greek Gift Sacrifice (Bxh7+)",
    themeTag: "Kingside Attack • Sacrifice",
    fen: "r1bq1rk1/pppn1ppp/4pn2/3p4/1b1P4/2NBPN2/PP3PPP/R1BQK2R w KQ - 0 8",
    playerColor: "w",
    goal: "Attack Black's castled king! Look for Bxh7+, Ng5+, and Qh5.",
  },
  {
    id: "iqp-attack",
    category: "MIDDLEGAME",
    title: "Isolated Queen's Pawn (IQP) Attack",
    themeTag: "Middlegame • Dynamic Piece Play",
    fen: "r1bq1rk1/pp3ppp/2n1pn2/2bp4/3P4/2N1PN2/PP2BPPP/R1BQ1RK1 w - - 0 10",
    playerColor: "w",
    goal: "Use active piece placement (Ne5, Bg5, Rd1) to compensate for the d4 pawn.",
  },
  {
    id: "opposite-castling",
    category: "MIDDLEGAME",
    title: "Opposite-Side Castling Pawn Storm",
    themeTag: "Middlegame • Attack",
    fen: "2kr1b1r/ppp1pppp/2n2n2/3q4/3P4/2N1BN2/PPPQ1PPP/2KR1B1R w - - 4 10",
    playerColor: "w",
    goal: "Launch a faster attack on the Black king before Black opens files on your king.",
  },
  {
    id: "back-rank-tactics",
    category: "MIDDLEGAME",
    title: "Back Rank & Deflection Tactics",
    themeTag: "Middlegame • Deflection",
    fen: "3r2k1/pp3ppp/2p5/4q3/4P3/1P3Q2/P4PPP/3R2K1 w - - 0 24",
    playerColor: "w",
    goal: "Spot the back-rank weakness and tactical deflection!",
  },

  // ENDGAME SITUATIONS
  {
    id: "lucena-position",
    category: "ENDGAME",
    title: "Lucena Position (Winning Rook Endgame)",
    themeTag: "Rook Endgame • Building a Bridge",
    fen: "1K1k4/1P6/8/8/8/8/r7/4R3 w - - 0 1",
    playerColor: "w",
    goal: "White's pawn is on the 7th rank. Use the 'Build a Bridge' technique (Re4!) to win.",
  },
  {
    id: "philidor-position",
    category: "ENDGAME",
    title: "Philidor Position (Drawing Rook Endgame)",
    themeTag: "Rook Endgame • 3rd Rank Defense",
    fen: "4k3/8/4K3/4P3/8/r7/8/5R2 b - - 0 1",
    playerColor: "b",
    goal: "Hold the draw as Black by keeping your rook on the 6th rank until White pushes e6.",
  },
  {
    id: "kp-opposition",
    category: "ENDGAME",
    title: "King & Pawn Opposition",
    themeTag: "Pawn Endgame • Key Squares",
    fen: "4k3/8/4K3/4P3/8/8/8/8 w - - 0 1",
    playerColor: "w",
    goal: "Use opposition and outflanking to promote your e-pawn!",
  },
  {
    id: "queen-vs-rook",
    category: "ENDGAME",
    title: "Queen vs Rook Endgame",
    themeTag: "Queen Endgame • Philidor Technique",
    fen: "3k4/3r4/8/8/8/8/4Q3/4K3 w - - 0 1",
    playerColor: "w",
    goal: "Force Black's king and rook to the edge and win the rook with forks/zugzwang.",
  },
  {
    id: "bishop-knight-mate",
    category: "ENDGAME",
    title: "Bishop + Knight Checkmate",
    themeTag: "Endgame • W-Maneuver",
    fen: "4k3/8/8/8/8/8/4BN2/4K3 w - - 0 1",
    playerColor: "w",
    goal: "Drive the lone Black king into a light-squared corner (a8 or h1) and checkmate!",
  },
];
