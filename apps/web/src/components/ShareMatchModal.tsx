"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import { QRCodeSVG } from "qrcode.react";
import {
  Check,
  Clock,
  Code2,
  Copy,
  Download,
  Film,
  FlipVertical2,
  Image as ImageIcon,
  Loader2,
  QrCode,
  Share2,
  X,
} from "lucide-react";
import { useChess7Theme } from "@/components/ThemeContext";
import {
  buildEmbedIframeSnippet,
  buildShareablePgn,
  drawChessDiagramOnCanvas,
  type ShareMoveItem,
} from "@/lib/shareMatch";

type ShareTab = "PGN" | "IMAGE" | "VIDEO" | "EMBED";

export interface ShareMatchModalProps {
  open: boolean;
  onClose: () => void;
  shareUrl: string;
  fen: string;
  initialFen?: string;
  whiteName: string;
  blackName: string;
  result?: string;
  timeControl?: string;
  termination?: string | null;
  variant?: string;
  moves: ShareMoveItem[];
  currentPly?: number;
  defaultOrientation?: "white" | "black";
}

export function ShareMatchModal({
  open,
  onClose,
  shareUrl,
  fen,
  initialFen,
  whiteName,
  blackName,
  result = "*",
  timeControl,
  termination,
  variant = "standard",
  moves,
  currentPly,
  defaultOrientation = "white",
}: ShareMatchModalProps) {
  const { theme } = useChess7Theme();
  const [tab, setTab] = useState<ShareTab>("PGN");
  const [includeTimestamps, setIncludeTimestamps] = useState(true);
  const [linkAtMove, setLinkAtMove] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Image & Video & Embed customization
  const [orientation, setOrientation] = useState<"white" | "black">(defaultOrientation);
  const [showCoords, setShowCoords] = useState(true);
  const [embedPuzzle, setEmbedPuzzle] = useState(false);
  const [recordingVideo, setRecordingVideo] = useState(false);
  const [videoSpeedMs, setVideoSpeedMs] = useState(550);

  const imageCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const finalShareUrl = useMemo(() => {
    if (!linkAtMove || typeof currentPly !== "number") return shareUrl;
    try {
      const u = new URL(shareUrl);
      u.searchParams.set("ply", String(currentPly));
      return u.toString();
    } catch {
      return `${shareUrl}#${currentPly}`;
    }
  }, [shareUrl, linkAtMove, currentPly]);

  const pgnText = useMemo(
    () =>
      buildShareablePgn({
        whiteName,
        blackName,
        result,
        timeControl,
        termination,
        variant,
        initialFen,
        moves,
        includeTimestamps,
      }),
    [whiteName, blackName, result, timeControl, termination, variant, initialFen, moves, includeTimestamps]
  );

  const embedSnippet = useMemo(
    () =>
      buildEmbedIframeSnippet({
        shareUrl: finalShareUrl,
        orientation,
        coordinates: showCoords,
        puzzleMode: embedPuzzle,
      }),
    [finalShareUrl, orientation, showCoords, embedPuzzle]
  );

  const lastMv = moves[moves.length - 1];
  const lastMovePair: [string, string] | null =
    lastMv?.from && lastMv?.to ? [lastMv.from, lastMv.to] : null;

  useEffect(() => {
    if (!open || tab !== "IMAGE" || !imageCanvasRef.current) return;
    drawChessDiagramOnCanvas(imageCanvasRef.current, {
      fen,
      orientation,
      lightSq: theme.lightSq,
      darkSq: theme.darkSq,
      highlightSq: theme.highlightLast,
      lastMove: lastMovePair,
      whiteName,
      blackName,
      result,
      coordinates: showCoords,
    });
  }, [open, tab, fen, orientation, theme, lastMovePair, whiteName, blackName, result, showCoords]);

  useEffect(() => {
    if (!open || tab !== "VIDEO" || !videoCanvasRef.current) return;
    drawChessDiagramOnCanvas(videoCanvasRef.current, {
      fen,
      orientation,
      lightSq: theme.lightSq,
      darkSq: theme.darkSq,
      highlightSq: theme.highlightLast,
      lastMove: lastMovePair,
      whiteName,
      blackName,
      result,
      coordinates: showCoords,
    });
  }, [open, tab, fen, orientation, theme, lastMovePair, whiteName, blackName, result, showCoords]);

  if (!open) return null;

  const copyValue = (key: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const handleDownloadPgn = () => {
    const blob = new Blob([pgnText], { type: "application/x-chess-pgn;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${whiteName}-vs-${blackName}.pgn`.replace(/\s+/g, "_");
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPng = () => {
    if (!imageCanvasRef.current) return;
    const url = imageCanvasRef.current.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `${whiteName}-vs-${blackName}.png`.replace(/\s+/g, "_");
    a.click();
  };

  const handleCopyImage = async () => {
    if (!imageCanvasRef.current || typeof ClipboardItem === "undefined") return;
    imageCanvasRef.current.toBlob(async (blob) => {
      if (!blob) return;
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        setCopiedKey("img");
        setTimeout(() => setCopiedKey(null), 1600);
      } catch {
        // fallback ignored
      }
    });
  };

  const handleExportReplayVideo = async () => {
    const canvas = videoCanvasRef.current;
    if (!canvas || typeof MediaRecorder === "undefined") return;
    setRecordingVideo(true);

    const stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, {
      mimeType: MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
        ? "video/webm;codecs=vp9"
        : "video/webm",
    });
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: "video/webm" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${whiteName}-vs-${blackName}-replay.webm`.replace(/\s+/g, "_");
      a.click();
      URL.revokeObjectURL(url);
      setRecordingVideo(false);
    };

    recorder.start();
    const replay = new Chess(initialFen || undefined);
    drawChessDiagramOnCanvas(canvas, {
      fen: replay.fen(),
      orientation,
      lightSq: theme.lightSq,
      darkSq: theme.darkSq,
      highlightSq: theme.highlightLast,
      whiteName,
      blackName,
      result,
      coordinates: showCoords,
    });
    await new Promise((r) => setTimeout(r, videoSpeedMs));

    for (const mv of moves) {
      try {
        const played = replay.move(mv.san);
        drawChessDiagramOnCanvas(canvas, {
          fen: replay.fen(),
          orientation,
          lightSq: theme.lightSq,
          darkSq: theme.darkSq,
          highlightSq: theme.highlightLast,
          lastMove: played ? [played.from, played.to] : null,
          whiteName,
          blackName,
          result,
          coordinates: showCoords,
        });
      } catch {
        break;
      }
      await new Promise((r) => setTimeout(r, videoSpeedMs));
    }

    await new Promise((r) => setTimeout(r, 800));
    recorder.stop();
  };

  const handleExportShortsVideo = async () => {
    if (typeof document === "undefined" || typeof MediaRecorder === "undefined") return;
    setRecordingVideo(true);

    const shortsCanvas = document.createElement("canvas");
    shortsCanvas.width = 720;
    shortsCanvas.height = 1280;
    const ctx = shortsCanvas.getContext("2d");
    if (!ctx) {
      setRecordingVideo(false);
      return;
    }

    const stream = shortsCanvas.captureStream(30);
    const recorder = new MediaRecorder(stream, {
      mimeType: MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
        ? "video/webm;codecs=vp9"
        : "video/webm",
    });
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: "video/webm" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${whiteName}-vs-${blackName}-short-9x16.webm`.replace(/\s+/g, "_");
      a.click();
      URL.revokeObjectURL(url);
      setRecordingVideo(false);
    };

    const replay = new Chess(initialFen || undefined);
    const climaxStart = Math.max(0, moves.length - 12);
    for (let i = 0; i < climaxStart; i++) {
      try {
        replay.move(moves[i].san);
      } catch {
        break;
      }
    }

    const boardCanvas = document.createElement("canvas");
    const drawShortFrame = (lastMove: [string, string] | null, moveLabel: string) => {
      ctx.fillStyle = "#090d16";
      ctx.fillRect(0, 0, 720, 1280);

      ctx.fillStyle = "#fbbf24";
      ctx.font = "bold 24px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("CHESS7 HIGHLIGHT", 360, 95);

      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 34px sans-serif";
      ctx.fillText(`${whiteName} vs ${blackName}`, 360, 150);

      drawChessDiagramOnCanvas(boardCanvas, {
        fen: replay.fen(),
        orientation,
        lightSq: theme.lightSq,
        darkSq: theme.darkSq,
        highlightSq: theme.highlightLast,
        lastMove,
        whiteName,
        blackName,
        result,
        coordinates: showCoords,
      });
      ctx.drawImage(boardCanvas, 30, 210, 660, 740);

      ctx.fillStyle = "#38bdf8";
      ctx.font = "bold 40px monospace";
      ctx.fillText(moveLabel, 360, 1045);

      ctx.fillStyle = "#94a3b8";
      ctx.font = "bold 22px sans-serif";
      ctx.fillText(`Result: ${result} • chess7-one.vercel.app`, 360, 1130);
    };

    recorder.start();
    drawShortFrame(null, climaxStart > 0 ? `Climax (Move ${Math.ceil((climaxStart + 1) / 2)})` : "Start");
    await new Promise((r) => setTimeout(r, 600));

    for (let i = climaxStart; i < moves.length; i++) {
      try {
        const played = replay.move(moves[i].san);
        drawShortFrame(
          played ? [played.from, played.to] : null,
          `${i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ` : `${Math.floor(i / 2) + 1}... `}${moves[i].san}`
        );
      } catch {
        break;
      }
      await new Promise((r) => setTimeout(r, videoSpeedMs));
    }

    await new Promise((r) => setTimeout(r, 900));
    recorder.stop();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="relative w-full max-w-lg rounded-3xl border border-white/15 bg-slate-900 p-5 shadow-2xl space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-lg font-black text-white">
            <Share2 className="h-4 w-4 text-amber-400" />
            Share Match
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-white/10 p-1.5 text-slate-300 hover:bg-white/20 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Direct Link Bar (Chess.com + Lichess Move Deep Link) */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-slate-950/80 px-3 py-2">
            <input
              readOnly
              value={finalShareUrl}
              className="min-w-0 flex-1 bg-transparent font-mono text-xs text-slate-200 outline-none"
            />
            <button
              type="button"
              onClick={() => copyValue("url", finalShareUrl)}
              className="rounded-lg bg-white/10 p-1.5 text-slate-200 hover:bg-white/20"
              title="Copy Share Link"
            >
              {copiedKey === "url" ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setShowQr((v) => !v)}
              className="rounded-lg bg-white/10 p-1.5 text-amber-300 hover:bg-white/20"
              title="Show QR Code"
            >
              <QrCode className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            {typeof currentPly === "number" ? (
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={linkAtMove}
                  onChange={(e) => setLinkAtMove(e.target.checked)}
                  className="accent-amber-400"
                />
                Link at move #{currentPly} (Lichess-style)
              </label>
            ) : (
              <span />
            )}
            {typeof navigator !== "undefined" && "share" in navigator && (
              <button
                type="button"
                onClick={() =>
                  void navigator.share({
                    title: `${whiteName} vs ${blackName} — Chess7`,
                    url: finalShareUrl,
                  }).catch(() => undefined)
                }
                className="font-bold text-cyan-300 hover:underline"
              >
                Native Share ↗
              </button>
            )}
          </div>
        </div>

        {showQr && (
          <div className="flex justify-center rounded-2xl bg-white p-4">
            <QRCodeSVG value={finalShareUrl} size={150} />
          </div>
        )}

        {/* Tabs */}
        <div className="grid grid-cols-4 border-b border-white/10 text-xs font-black">
          {(
            [
              { id: "PGN", label: "PGN", icon: Copy },
              { id: "IMAGE", label: "Image", icon: ImageIcon },
              { id: "VIDEO", label: "Replay", icon: Film },
              { id: "EMBED", label: "Embed", icon: Code2 },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex items-center justify-center gap-1.5 border-b-2 py-2.5 transition ${
                tab === t.id
                  ? "border-amber-400 text-white"
                  : "border-transparent text-slate-400 hover:text-slate-200"
              }`}
            >
              <t.icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab Body */}
        {tab === "PGN" && (
          <div className="space-y-3">
            <div>
              <div className="mb-1 text-[11px] font-black uppercase text-slate-400">FEN</div>
              <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-slate-950/80 px-3 py-2">
                <input
                  readOnly
                  value={fen}
                  className="min-w-0 flex-1 bg-transparent font-mono text-xs text-slate-200 outline-none"
                />
                <button
                  type="button"
                  onClick={() => copyValue("fen", fen)}
                  className="rounded-lg bg-white/10 p-1.5 text-slate-200 hover:bg-white/20"
                >
                  {copiedKey === "fen" ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[11px] font-black uppercase text-slate-400">PGN</span>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-bold text-slate-300">
                  <input
                    type="checkbox"
                    checked={includeTimestamps}
                    onChange={(e) => setIncludeTimestamps(e.target.checked)}
                    className="accent-emerald-400"
                  />
                  <Clock className="h-3.5 w-3.5 text-slate-400" />
                  Timestamps
                </label>
              </div>
              <div className="relative">
                <textarea
                  readOnly
                  rows={7}
                  value={pgnText}
                  className="w-full rounded-xl border border-white/10 bg-slate-950/80 p-3 font-mono text-xs text-slate-200 outline-none"
                />
                <button
                  type="button"
                  onClick={() => copyValue("pgn", pgnText)}
                  className="absolute bottom-3 right-3 rounded-lg bg-white/15 p-1.5 text-slate-200 hover:bg-white/25"
                  title="Copy PGN"
                >
                  {copiedKey === "pgn" ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={handleDownloadPgn}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-2.5 text-sm font-black text-slate-950 hover:bg-emerald-400"
            >
              <Download className="h-4 w-4" /> Download .pgn
            </button>
          </div>
        )}

        {tab === "IMAGE" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={() => setOrientation((o) => (o === "white" ? "black" : "white"))}
                className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 font-bold text-slate-200"
              >
                <FlipVertical2 className="h-3.5 w-3.5" /> Flip ({orientation})
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 font-bold text-slate-300">
                <input
                  type="checkbox"
                  checked={showCoords}
                  onChange={(e) => setShowCoords(e.target.checked)}
                  className="accent-amber-400"
                />
                Coordinates
              </label>
            </div>
            <canvas
              ref={imageCanvasRef}
              className="mx-auto max-h-64 w-auto rounded-xl border border-white/10"
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleCopyImage}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-white/10 py-2.5 text-xs font-bold text-white hover:bg-white/20"
              >
                {copiedKey === "img" ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                Copy Image
              </button>
              <button
                type="button"
                onClick={handleDownloadPng}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2.5 text-xs font-black text-slate-950 hover:bg-emerald-400"
              >
                <Download className="h-4 w-4" /> Download .png
              </button>
            </div>
          </div>
        )}

        {tab === "VIDEO" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={() => setOrientation((o) => (o === "white" ? "black" : "white"))}
                className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 font-bold text-slate-200"
              >
                <FlipVertical2 className="h-3.5 w-3.5" /> Flip ({orientation})
              </button>
              <select
                value={videoSpeedMs}
                onChange={(e) => setVideoSpeedMs(Number(e.target.value))}
                className="rounded-xl bg-slate-950 px-3 py-1.5 font-bold text-white border border-white/15"
              >
                <option value={900}>0.5× Slow</option>
                <option value={550}>1× Normal</option>
                <option value={280}>2× Fast</option>
              </select>
            </div>
            <canvas
              ref={videoCanvasRef}
              className="mx-auto max-h-60 w-auto rounded-xl border border-white/10"
            />
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={recordingVideo || moves.length === 0}
                onClick={handleExportReplayVideo}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-2.5 text-xs font-black text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {recordingVideo ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Rendering...
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4" /> Full Replay (.webm)
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={recordingVideo || moves.length === 0}
                onClick={handleExportShortsVideo}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 py-2.5 text-xs font-black text-slate-950 hover:bg-amber-300 disabled:opacity-50"
              >
                <Download className="h-4 w-4" /> 9:16 Vertical Short
              </button>
            </div>
          </div>
        )}

        {tab === "EMBED" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
              <button
                type="button"
                onClick={() => setOrientation((o) => (o === "white" ? "black" : "white"))}
                className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 font-bold text-slate-200"
              >
                <FlipVertical2 className="h-3.5 w-3.5" /> {orientation}
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 font-bold">
                <input
                  type="checkbox"
                  checked={showCoords}
                  onChange={(e) => setShowCoords(e.target.checked)}
                  className="accent-amber-400"
                />
                Coordinates
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 font-bold">
                <input
                  type="checkbox"
                  checked={embedPuzzle}
                  onChange={(e) => setEmbedPuzzle(e.target.checked)}
                  className="accent-amber-400"
                />
                Puzzle View
              </label>
            </div>
            <textarea
              readOnly
              rows={4}
              value={embedSnippet}
              className="w-full rounded-xl border border-white/10 bg-slate-950/80 p-3 font-mono text-xs text-slate-200 outline-none"
            />
            <button
              type="button"
              onClick={() => copyValue("embed", embedSnippet)}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-2.5 text-sm font-black text-slate-950 hover:bg-emerald-400"
            >
              {copiedKey === "embed" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copiedKey === "embed" ? "Embed Snippet Copied!" : "Copy Embed Code"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
