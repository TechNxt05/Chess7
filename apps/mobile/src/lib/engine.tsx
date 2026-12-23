import React, { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { Chess } from "chess.js";
import { WEB_BASE } from "./api";

/**
 * Stockfish 19 on the phone. React Native cannot run WebAssembly, so a hidden browser view runs the
 * same engine file the website uses. It is downloaded once and then kept by the browser view's cache.
 */
export interface EngineResult {
  /** Always from White's side. */
  cp: number;
  mate: number | null;
  bestUci: string | null;
  bestSan: string | null;
  pvSan: string[];
  depth: number;
}
export interface EngineOptions {
  moveTimeMs?: number;
  /** 0-20; leave out for full strength. */
  skill?: number;
  signal?: AbortSignal;
}

const PAGE = `<!doctype html><script>
var post = function (m) { window.ReactNativeWebView.postMessage(String(m)); };
try {
  var w = new Worker("/stockfish/stockfish-19-lite-single.js");
  w.onmessage = function (e) { post(e.data); };
  w.onerror = function () { post("crashed"); };
  window.send = function (c) { w.postMessage(c); };
  send("uci");
} catch (e) { post("crashed"); }
</script>`;

let mountHost: ((on: boolean) => void) | null = null;
let send: ((command: string) => void) | null = null;
let onLine: ((line: string) => void) | null = null;
let ready: Promise<boolean> | null = null;
let queue: Promise<unknown> = Promise.resolve();

function stopEngine(): void {
  ready = null;
  send = null;
  onLine = null;
  mountHost?.(false);
}

function startEngine(): Promise<boolean> {
  ready ??= new Promise<boolean>((resolve) => {
    if (!mountHost) return resolve(false);
    const timer = setTimeout(() => finish(false), 25_000);
    const finish = (ok: boolean) => {
      clearTimeout(timer);
      if (!ok) stopEngine();
      resolve(ok);
    };
    onLine = (line) => {
      if (line.includes("uciok")) finish(true);
      else if (line === "crashed") finish(false);
    };
    mountHost(true);
  });
  return ready;
}

async function search(fen: string, options: EngineOptions): Promise<EngineResult | null> {
  if (options.signal?.aborted || !(await startEngine()) || options.signal?.aborted) return null;
  const moveTimeMs = options.moveTimeMs ?? 500;
  const blackToMove = fen.split(" ")[1] === "b";
  return new Promise((resolve) => {
    const last = { cp: 0, mate: null as number | null, pv: [] as string[], depth: 0 };
    const stop = () => send?.("stop");
    const finish = (result: EngineResult | null) => {
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", stop);
      onLine = null;
      resolve(result);
    };
    const timer = setTimeout(() => {
      stopEngine();
      finish(null);
    }, moveTimeMs + 8000);
    options.signal?.addEventListener("abort", stop);

    onLine = (line) => {
      if (line === "crashed") {
        stopEngine();
        finish(null);
      } else if (line.startsWith("info ") && line.includes(" pv ")) {
        const score = /score (cp|mate) (-?\d+)/.exec(line);
        if (!score) return;
        const value = Number(score[2]) * (blackToMove ? -1 : 1);
        last.mate = score[1] === "mate" ? value : null;
        last.cp = score[1] === "mate" ? (value > 0 ? 10_000 : -10_000) : value;
        last.depth = Number(/depth (\d+)/.exec(line)?.[1] ?? 0);
        last.pv = line.split(" pv ")[1]!.trim().split(/\s+/);
      } else if (line.startsWith("bestmove")) {
        const best = line.split(" ")[1] ?? "";
        const bestUci = /^[a-h][1-8][a-h][1-8]/.test(best) ? best : null;
        const pvSan = uciLineToSan(fen, last.pv[0] === bestUci || !bestUci ? last.pv : [bestUci]);
        finish({ cp: last.cp, mate: last.mate, depth: last.depth, bestUci, bestSan: pvSan[0] ?? null, pvSan });
      }
    };
    send?.("ucinewgame");
    send?.(`setoption name Skill Level value ${options.skill ?? 20}`);
    send?.(`position fen ${fen}`);
    send?.(`go movetime ${moveTimeMs}`);
  });
}

function uciLineToSan(fen: string, line: string[]): string[] {
  const san: string[] = [];
  try {
    const chess = new Chess(fen);
    for (const uci of line.slice(0, 8)) {
      san.push(chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san);
    }
  } catch {
    // keep the moves that made sense
  }
  return san;
}

/** Null when the engine is not available (no internet on first use) or the search was cancelled. */
export function analyzeOnDevice(fen: string, options: EngineOptions = {}): Promise<EngineResult | null> {
  try {
    if (new Chess(fen).isGameOver()) return Promise.resolve(null);
  } catch {
    return Promise.resolve(null);
  }
  const run = queue.then(() => search(fen, options)).catch(() => null);
  queue = run;
  return run;
}

export function formatEval(cp: number, mate: number | null): string {
  if (mate !== null) return mate > 0 ? `M${mate}` : `-M${Math.abs(mate)}`;
  return `${cp > 0 ? "+" : ""}${(cp / 100).toFixed(2)}`;
}

/** Mounted once at the root. The browser view exists only after something asks for the engine. */
export function EngineHost() {
  /** 0 = no engine. Every start gets a new number, so a crashed engine is never reused. */
  const [run, setRun] = useState(0);
  const countRef = useRef(0);
  const viewRef = useRef<WebView>(null);
  const source = useMemo(() => ({ html: PAGE, baseUrl: WEB_BASE }), []);

  useEffect(() => {
    mountHost = (on) => setRun(on ? ++countRef.current : 0);
    return () => {
      mountHost = null;
    };
  }, []);

  if (!run) return null;
  return (
    <View style={{ position: "absolute", width: 1, height: 1, opacity: 0 }} pointerEvents="none">
      <WebView
        key={run}
        ref={viewRef}
        source={source}
        originWhitelist={["*"]}
        javaScriptEnabled
        cacheMode="LOAD_CACHE_ELSE_NETWORK"
        onMessage={(e: WebViewMessageEvent) => {
          send ??= (command) => viewRef.current?.injectJavaScript(`window.send(${JSON.stringify(command)});true;`);
          onLine?.(e.nativeEvent.data);
        }}
        onRenderProcessGone={stopEngine}
      />
    </View>
  );
}
