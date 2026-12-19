"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Copy,
  Database,
  ExternalLink,
  Search,
  ShieldAlert,
  Target,
  Upload,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { Chess7Board } from "@/components/Chess7Board";
import { apiFetch } from "@/lib/api";
import { parsePgnToDnaGames, type DnaGameInput } from "@/lib/chessDna";
import { INITIAL_STANDARD_FEN } from "@/lib/moveTree";
import {
  buildOpeningIntelligenceReport,
  compareLineWithMasters,
  fetchLichessPublicGames,
  type MasterDatabaseComparison,
  type OpeningLineSummary,
} from "@/lib/opponentPrep";

export default function OpponentPrepPage() {
  const { user } = useAuth();
  const [lichessUsername, setLichessUsername] = useState("");
  const [targetName, setTargetName] = useState("Target Player");
  const [games, setGames] = useState<DnaGameInput[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showPgnBox, setShowPgnBox] = useState(false);
  const [pgnInput, setPgnInput] = useState("");

  const [sideTab, setSideTab] = useState<"w" | "b">("w");
  const [selectedLine, setSelectedLine] = useState<OpeningLineSummary | null>(null);
  const [masterData, setMasterData] = useState<MasterDatabaseComparison | null>(null);
  const [loadingMaster, setLoadingMaster] = useState(false);

  const report = useMemo(
    () => buildOpeningIntelligenceReport(targetName, games),
    [targetName, games]
  );

  const activeLines = sideTab === "w" ? report.whiteLines : report.blackLines;

  useEffect(() => {
    if (activeLines[0]) {
      setSelectedLine(activeLines[0]);
    } else {
      setSelectedLine(null);
    }
  }, [sideTab, report.totalGames]);

  useEffect(() => {
    if (!selectedLine?.lastFen) {
      setMasterData(null);
      return;
    }
    let cancelled = false;
    setLoadingMaster(true);
    void compareLineWithMasters(selectedLine.lastFen)
      .then((res) => {
        if (!cancelled) setMasterData(res);
      })
      .finally(() => {
        if (!cancelled) setLoadingMaster(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedLine?.lastFen]);

  const handleFetchLichess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lichessUsername.trim()) return;
    setLoading(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const fetched = await fetchLichessPublicGames(lichessUsername.trim(), 30);
      setTargetName(lichessUsername.trim());
      setGames(fetched);
      setNotice(`Loaded ${fetched.length} public Lichess games for "${lichessUsername.trim()}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to fetch public Lichess games.");
    } finally {
      setLoading(false);
    }
  };

  const handleLoadMyChess7 = async () => {
    if (!user) {
      setErrorMsg("Please log in to load your Chess7 games.");
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ games: DnaGameInput[] }>("/api/dna/games");
      setTargetName(user.username);
      setGames(res.games ?? []);
      setNotice(`Loaded ${(res.games ?? []).length} Chess7 games for ${user.username}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load your Chess7 games.");
    } finally {
      setLoading(false);
    }
  };

  const handleImportPgn = () => {
    setErrorMsg(null);
    const parsed = parsePgnToDnaGames(pgnInput, targetName);
    if (parsed.length === 0) {
      setErrorMsg("No valid PGN games found.");
      return;
    }
    setGames(parsed);
    setShowPgnBox(false);
    setPgnInput("");
    setNotice(`Imported ${parsed.length} PGN game(s) for analysis.`);
  };

  const handleCopyReport = () => {
    const lines = [
      `# Opening Prep Report: ${report.targetName}`,
      `Sample: ${report.totalGames} games (${report.whiteGames} White, ${report.blackGames} Black)`,
      `Confidence: ${report.overallConfidence} — ${report.confidenceNote}`,
      "",
      "## Top White Openings",
      ...(report.whiteLines.slice(0, 5).map(
        (l) => `- ${l.openingName} (${l.sanLine}): ${l.count}g, ${l.winRate}% [${l.confidence}]`
      )),
      "",
      "## Top Black Openings",
      ...(report.blackLines.slice(0, 5).map(
        (l) => `- ${l.openingName} (${l.sanLine}): ${l.count}g, ${l.winRate}% [${l.confidence}]`
      )),
      "",
      "## Evidence-Backed Weaknesses",
      ...(report.evidenceWeaknesses.length > 0
        ? report.evidenceWeaknesses.map((w) => `- ${w.openingName}: ${w.note}`)
        : ["- None confirmed in this sample."]),
    ].join("\n");

    void navigator.clipboard?.writeText(lines);
    setNotice("Preparation report copied to clipboard!");
  };

  const confidenceBadgeClass =
    report.overallConfidence === "HIGH"
      ? "bg-emerald-500/15 text-emerald-300"
      : report.overallConfidence === "MODERATE"
        ? "bg-amber-500/15 text-amber-300"
        : "bg-rose-500/15 text-rose-300";

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 rounded-3xl border border-white/10 bg-slate-900/70 p-6 sm:flex-row sm:items-center">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-amber-400/15 px-3 py-1 text-xs font-bold text-amber-300">
            <Target className="h-3.5 w-3.5" />
            Opening Intelligence &amp; Opponent Preparation
          </div>
          <h1 className="mt-2 text-2xl font-black text-white">
            Scout Open Repertoires &amp; Master Alternatives
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Analyze public Lichess games, imported PGNs, or your own Chess7 games against the Lichess Masters &amp; Open Databases.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowPgnBox((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-white/10"
          >
            <Upload className="h-3.5 w-3.5 text-cyan-400" /> Import PGN
          </button>
          <button
            type="button"
            onClick={handleLoadMyChess7}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/20"
          >
            <BookOpen className="h-3.5 w-3.5 text-amber-400" /> My Chess7 Games
          </button>
          {report.totalGames > 0 && (
            <button
              type="button"
              onClick={handleCopyReport}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400/20 px-3.5 py-2 text-xs font-black text-emerald-300 hover:bg-emerald-400/30"
            >
              <Copy className="h-3.5 w-3.5" /> Copy Report
            </button>
          )}
        </div>
      </div>

      {/* Lichess Public Search */}
      <form
        onSubmit={handleFetchLichess}
        className="flex flex-col gap-3 rounded-3xl border border-white/10 bg-slate-900/70 p-4 sm:flex-row sm:items-center"
      >
        <div className="flex flex-1 items-center gap-2 rounded-xl border border-white/10 bg-slate-950 px-3 py-2">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            value={lichessUsername}
            onChange={(e) => setLichessUsername(e.target.value)}
            placeholder="Enter public Lichess username (e.g. DrNykterstein, EricRosen)..."
            className="w-full bg-transparent text-xs font-bold text-white focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-black text-slate-950 hover:bg-amber-300 disabled:opacity-50"
        >
          {loading ? "Fetching Public Games..." : "Scout Lichess User"}
        </button>
      </form>

      {notice && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs font-bold text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-bold text-rose-300">
          {errorMsg}
        </div>
      )}

      {showPgnBox && (
        <div className="rounded-3xl border border-white/10 bg-slate-900/80 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-black uppercase text-slate-400">
              Target Player Name in PGN
            </span>
            <input
              value={targetName}
              onChange={(e) => setTargetName(e.target.value)}
              className="rounded-xl border border-white/15 bg-slate-950 px-3 py-1.5 text-xs font-bold text-white"
            />
          </div>
          <textarea
            value={pgnInput}
            onChange={(e) => setPgnInput(e.target.value)}
            rows={5}
            placeholder="Paste multi-game PGNs here..."
            className="w-full rounded-2xl border border-white/10 bg-slate-950 p-3 font-mono text-xs text-slate-200 focus:border-cyan-400 focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowPgnBox(false)}
              className="rounded-xl px-3 py-1.5 text-xs font-bold text-slate-400"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleImportPgn}
              className="rounded-xl bg-cyan-400 px-4 py-1.5 text-xs font-black text-slate-950"
            >
              Analyze PGNs
            </button>
          </div>
        </div>
      )}

      {/* Sample & Confidence Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-white/10 bg-slate-900/70 p-4 text-xs">
        <div className="space-y-1">
          <div className="font-black text-white">
            {report.targetName} — {report.totalGames} Games ({report.whiteGames} White · {report.blackGames} Black)
          </div>
          <div className="text-slate-400">{report.confidenceNote}</div>
        </div>
        <span className={`rounded-full px-3 py-1 text-[11px] font-black ${confidenceBadgeClass}`}>
          Confidence: {report.overallConfidence}
        </span>
      </div>

      {report.totalGames > 0 && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left: Recurring Opening Lines & Weaknesses */}
          <div className="lg:col-span-7 space-y-5">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSideTab("w")}
                className={`flex-1 rounded-xl py-2.5 text-xs font-black ${
                  sideTab === "w" ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-300"
                }`}
              >
                ♔ As White ({report.whiteGames})
              </button>
              <button
                type="button"
                onClick={() => setSideTab("b")}
                className={`flex-1 rounded-xl py-2.5 text-xs font-black ${
                  sideTab === "b" ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-300"
                }`}
              >
                ♚ As Black ({report.blackGames})
              </button>
            </div>

            <div className="rounded-3xl border border-white/10 bg-slate-900/70 p-4 space-y-2.5">
              <div className="text-xs font-black uppercase tracking-wider text-slate-400">
                Recurring Opening Sequences (Click to Compare vs Masters)
              </div>
              {activeLines.length === 0 ? (
                <p className="text-xs text-slate-500">No games recorded on this color.</p>
              ) : (
                activeLines.slice(0, 12).map((line) => (
                  <button
                    key={line.key}
                    type="button"
                    onClick={() => setSelectedLine(line)}
                    className={`w-full rounded-2xl border p-3 text-left transition ${
                      selectedLine?.key === line.key
                        ? "border-amber-400/60 bg-amber-400/10"
                        : "border-white/10 bg-slate-950/60 hover:bg-slate-950"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-white">{line.openingName}</span>
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-bold text-slate-300">
                          {line.count}g · {line.confidence}
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 font-mono text-[11px] font-black ${
                            line.winRate >= 55
                              ? "bg-emerald-500/15 text-emerald-300"
                              : line.winRate >= 43
                                ? "bg-amber-500/15 text-amber-300"
                                : "bg-rose-500/15 text-rose-300"
                          }`}
                        >
                          {line.winRate}%
                        </span>
                      </div>
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-slate-400">{line.sanLine}</div>
                  </button>
                ))
              )}
            </div>

            {/* Weaknesses & Gaps */}
            <div className="rounded-3xl border border-white/10 bg-slate-900/70 p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-300">
                <ShieldAlert className="h-4 w-4" />
                Evidence-Backed Weaknesses &amp; Gaps
              </div>
              {report.evidenceWeaknesses.map((w, i) => (
                <div
                  key={i}
                  className="rounded-2xl border border-rose-500/20 bg-rose-500/5 p-3 text-xs"
                >
                  <div className="font-black text-rose-200">
                    {w.openingName} ({w.color === "w" ? "White" : "Black"})
                  </div>
                  <div className="text-slate-300 mt-0.5">{w.note}</div>
                </div>
              ))}
              {report.repertoireGaps.map((g, i) => (
                <div
                  key={i}
                  className="flex items-start gap-2 rounded-2xl bg-slate-950/60 p-3 text-xs text-slate-300"
                >
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span>{g}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Right: Board Preview & Lichess Master Database Comparison */}
          <div className="lg:col-span-5 space-y-4">
            <Chess7Board
              fen={selectedLine?.lastFen ?? INITIAL_STANDARD_FEN}
              orientation={sideTab === "w" ? "white" : "black"}
              movableColor="none"
            />

            <div className="rounded-3xl border border-white/10 bg-slate-900/70 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-black text-cyan-300">
                  <Database className="h-4 w-4" />
                  {masterData ? `${masterData.source} (${masterData.totalGames.toLocaleString()} games)` : "Master Database"}
                </div>
                {selectedLine && (
                  <Link
                    href={`/analysis?fen=${encodeURIComponent(selectedLine.lastFen)}`}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300 hover:underline"
                  >
                    Analysis Studio <ExternalLink className="h-3 w-3" />
                  </Link>
                )}
              </div>

              {loadingMaster ? (
                <p className="text-xs text-slate-400">Querying Lichess Opening Explorer...</p>
              ) : !masterData || masterData.moves.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Position has left the Lichess Master/Open database. Open in Analysis Studio for Stockfish 19 verification.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {masterData.moves.map((m) => (
                    <div
                      key={m.uci}
                      className="flex items-center justify-between rounded-xl bg-slate-950/60 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-mono font-black text-white">{m.san}</span>
                        <span className="ml-2 text-[11px] text-slate-400">
                          {m.total.toLocaleString()} games
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-300">
                        <span className="text-white">{m.whitePct}%</span> /{" "}
                        <span className="text-slate-400">{m.drawPct}%</span> /{" "}
                        <span className="text-amber-300">{m.blackPct}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
