import { Chess } from "chess.js";

const PIECE_WORDS: Record<string, string> = {
  knight: "N",
  night: "N",
  horse: "N",
  bishop: "B",
  rook: "R",
  castle: "R",
  queen: "Q",
  king: "K",
  pawn: "",
};

const FILE_WORDS: Record<string, string> = {
  alpha: "a",
  bravo: "b",
  charlie: "c",
  delta: "d",
  echo: "e",
  foxtrot: "f",
  golf: "g",
  hotel: "h",
};

/**
 * Parses natural spoken chess phrases (e.g. "knight f3", "e4", "bishop takes c4",
 * "castle kingside", "queen d8 check") into a matching legal Chess move.
 */
export function parseSpokenChessMove(
  transcript: string,
  fen: string
): { from: string; to: string; promotion?: "q" | "r" | "b" | "n"; san: string } | null {
  const raw = transcript.toLowerCase().replace(/[^a-z0-9\s]/g, " ").trim();
  if (!raw) return null;

  const chess = new Chess(fen);
  const legal = chess.moves({ verbose: true });

  if (/castle(s)?\s*(king\s*side|short)/.test(raw) || raw === "o o") {
    const mv = legal.find((m) => m.san === "O-O");
    return mv ? { from: mv.from, to: mv.to, san: mv.san } : null;
  }
  if (/castle(s)?\s*(queen\s*side|long)/.test(raw) || raw === "o o o") {
    const mv = legal.find((m) => m.san === "O-O-O");
    return mv ? { from: mv.from, to: mv.to, san: mv.san } : null;
  }

  let normalized = raw
    .replace(/\b(takes|captures|to|on|check|mate|checkmate)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  for (const [word, file] of Object.entries(FILE_WORDS)) {
    normalized = normalized.replace(new RegExp(`\\b${word}\\b`, "g"), file);
  }

  // Extract piece prefix if present
  let pieceLetter = "";
  for (const [word, letter] of Object.entries(PIECE_WORDS)) {
    if (normalized.startsWith(word + " ")) {
      pieceLetter = letter;
      normalized = normalized.slice(word.length).trim();
      break;
    }
  }

  // Collapse "e 4" -> "e4"
  const compact = normalized.replace(/\s+/g, "");
  const sqMatch = compact.match(/([a-h][1-8])$/);
  if (!sqMatch) return null;
  const targetSq = sqMatch[1];

  const matching = legal.filter((m) => {
    if (m.to !== targetSq) return false;
    if (pieceLetter) return m.piece === pieceLetter.toLowerCase();
    return m.piece === "p";
  });

  if (matching.length === 1) {
    const m = matching[0];
    return {
      from: m.from,
      to: m.to,
      promotion: (m.promotion as "q" | "r" | "b" | "n" | undefined) ?? undefined,
      san: m.san,
    };
  }

  // Disambiguation fallback (e.g. "knight b d2" or exact SAN match)
  const exact = legal.find(
    (m) => m.san.toLowerCase().replace(/[+#]/g, "") === `${pieceLetter.toLowerCase()}${compact}`
  );
  if (exact) {
    return {
      from: exact.from,
      to: exact.to,
      promotion: (exact.promotion as "q" | "r" | "b" | "n" | undefined) ?? undefined,
      san: exact.san,
    };
  }

  return null;
}

export function speakChessText(text: string): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.05;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speech errors
  }
}

export function startVoiceMoveRecognition(
  onTranscript: (transcript: string) => void,
  onError: (message: string) => void
): void {
  if (typeof window === "undefined") {
    onError("Voice recognition is only available in the browser.");
    return;
  }
  const win = window as unknown as {
    SpeechRecognition?: new () => {
      lang: string;
      interimResults: boolean;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      start: () => void;
    };
    webkitSpeechRecognition?: new () => {
      lang: string;
      interimResults: boolean;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      start: () => void;
    };
  };
  const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
  if (!SR) {
    onError("SpeechRecognition not supported in this browser.");
    return;
  }
  const rec = new SR();
  rec.lang = "en-US";
  rec.interimResults = false;
  rec.onresult = (e) => {
    const text = e.results[0]?.[0]?.transcript ?? "";
    onTranscript(text);
  };
  rec.onerror = () => onError("Voice recognition failed — try again.");
  rec.start();
}
