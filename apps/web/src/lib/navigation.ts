import {
  Activity,
  BookOpen,
  Bot,
  Brain,
  Cpu,
  Crown,
  Dna,
  Eye,
  FlaskConical,
  Gamepad2,
  GitCompare,
  GraduationCap,
  Hand,
  Layers,
  Lightbulb,
  MessageSquareCode,
  Microscope,
  Puzzle,
  Search,
  Settings,
  Sparkles,
  Swords,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react";

/** Every menu on the site is drawn from these lists, so a new page is added in one place. */
export interface NavItem {
  href: string;
  label: string;
  desc: string;
  icon: LucideIcon;
}
export interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

export const PLAY_ITEMS: NavItem[] = [
  { href: "/play", label: "Online & Bots", desc: "Matchmaking, 9 variants & Stockfish bots", icon: Swords },
  { href: "/hand-brain", label: "Hand & Brain (2v2)", desc: "Brain picks the piece, Hand moves it", icon: Hand },
  { href: "/bughouse", label: "Bughouse (2v2)", desc: "Captures go to your partner's pocket", icon: Users },
  { href: "/tournaments", label: "Tournaments", desc: "Swiss, Arena & Round-Robin", icon: Trophy },
];

export const TRAIN_ITEMS: NavItem[] = [
  { href: "/puzzles", label: "Puzzles", desc: "Library, Rush, Survival & Speedrun", icon: Puzzle },
  { href: "/repertoires", label: "Opening Repertoires", desc: "Spaced-repetition opening drills", icon: BookOpen },
  { href: "/endgames", label: "Endgame University", desc: "Tablebase & Stockfish drills", icon: Crown },
  { href: "/learn", label: "Mastery Academy", desc: "Openings & endgame lessons", icon: GraduationCap },
  { href: "/vision", label: "Blindfold & Fog", desc: "Visualization drills", icon: Eye },
  { href: "/guess-master", label: "Guess the Master Move", desc: "Predict moves from real GM games", icon: Lightbulb },
];

export const REVIEW_ITEMS: NavItem[] = [
  { href: "/analysis", label: "Analysis Studio", desc: "Stockfish 19, Lichess Cloud & AI Coach", icon: Brain },
  { href: "/prep", label: "Opponent Prep", desc: "Scout an opponent's openings", icon: Search },
  { href: "/dna", label: "Chess DNA & Clones", desc: "Your style, and bots that copy it", icon: Dna },
];

export const LAB_HOME: NavItem = {
  href: "/chess-lab",
  label: "Overview",
  desc: "What the Lab can do & model health",
  icon: FlaskConical,
};

export const LAB_GROUPS: NavGroup[] = [
  {
    id: "lab-play",
    label: "Play",
    items: [
      { href: "/chess-lab/play", label: "Play AI", desc: "Challenge a Lab model", icon: Bot },
      { href: "/chess-lab/battles", label: "AI Battles", desc: "Live AI-vs-AI matches", icon: Swords },
      { href: "/chess-lab/scenarios", label: "Hypotheticals", desc: "Custom armies & boards to 256×256", icon: Gamepad2 },
      { href: "/chess-lab/tournaments", label: "AI Tournaments", desc: "Round-robins between models", icon: Trophy },
    ],
  },
  {
    id: "lab-analyse",
    label: "Analyse",
    items: [
      { href: "/chess-lab/compare", label: "Compare", desc: "Several models on one position", icon: GitCompare },
      { href: "/chess-lab/debate", label: "AI Debate", desc: "Three rounds, checked by Stockfish", icon: MessageSquareCode },
      { href: "/chess-lab/explorer", label: "Explorer & Coach", desc: "Master games, top moves & AI coach", icon: Microscope },
      { href: "/chess-lab/hybrid", label: "Hybrid AI", desc: "One model plays, another checks", icon: Layers },
    ],
  },
  {
    id: "lab-results",
    label: "Results",
    items: [
      { href: "/chess-lab/leaderboard", label: "Leaderboard", desc: "Model Elo from recorded games", icon: Sparkles },
      { href: "/chess-lab/benchmarks", label: "Benchmarks", desc: "Test suites & CSV/JSON export", icon: Cpu },
      { href: "/chess-lab/disagreements", label: "Disagreements", desc: "Positions where models split", icon: Activity },
    ],
  },
  {
    id: "lab-settings",
    label: "Settings",
    items: [{ href: "/chess-lab/settings", label: "AI Config", desc: "Provider & engine status", icon: Settings }],
  },
];

/** True on the page itself and everything below it, but not on pages that merely start the same way. */
export function isActivePath(pathname: string | null | undefined, href: string): boolean {
  return pathname === href || Boolean(pathname?.startsWith(`${href}/`));
}
