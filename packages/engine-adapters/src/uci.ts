import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import readline from "node:readline";

export interface UciInfoLine {
  multipv: number;
  depth: number;
  nodes?: number;
  nps?: number;
  cp: number | null;
  mate: number | null;
  pv: string[];
}

export interface UciGoResult {
  bestMoveUci: string | null;
  ponderUci: string | null;
  lines: UciInfoLine[];
  elapsedMs: number;
}

export interface UciEngineOptions {
  binaryPath: string;
  args?: string[];
  startupTimeoutMs?: number;
}

export function parseUciInfoLine(line: string): UciInfoLine | null {
  if (!line.startsWith("info ") || !line.includes(" pv ")) return null;
  const tokens = line.trim().split(/\s+/);

  let multipv = 1;
  let depth = 0;
  let nodes: number | undefined;
  let nps: number | undefined;
  let cp: number | null = null;
  let mate: number | null = null;
  let pv: string[] = [];

  for (let i = 1; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === "multipv" && tokens[i + 1]) {
      multipv = Number(tokens[++i]) || 1;
    } else if (tok === "depth" && tokens[i + 1]) {
      depth = Number(tokens[++i]) || 0;
    } else if (tok === "nodes" && tokens[i + 1]) {
      nodes = Number(tokens[++i]);
    } else if (tok === "nps" && tokens[i + 1]) {
      nps = Number(tokens[++i]);
    } else if (tok === "score" && tokens[i + 1] && tokens[i + 2]) {
      const kind = tokens[++i];
      const val = Number(tokens[++i]);
      if (kind === "cp" && Number.isFinite(val)) {
        cp = val;
        mate = null;
      } else if (kind === "mate" && Number.isFinite(val)) {
        mate = val;
        cp = null;
      }
    } else if (tok === "pv") {
      pv = tokens.slice(i + 1);
      break;
    }
  }

  if (pv.length === 0) return null;
  return { multipv, depth, nodes, nps, cp, mate, pv };
}

export function cpToWhiteWinPct(cp: number | null, mate: number | null, sideToMove: "w" | "b"): number {
  if (mate !== null) {
    const mateForWhite = sideToMove === "w" ? mate : -mate;
    return mateForWhite > 0 ? 99.9 : 0.1;
  }
  if (cp === null) return 50;
  const whiteCp = sideToMove === "w" ? cp : -cp;
  const winPct = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * whiteCp)) - 1);
  return Math.round(winPct * 10) / 10;
}

export class UciEngineProcess {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private rl: readline.Interface | null = null;
  private waiters: Array<(line: string) => void> = [];
  private failures: Array<(err: Error) => void> = [];
  private engineName: string | undefined;

  constructor(private readonly opts: UciEngineOptions) {}

  async start(): Promise<{ name?: string }> {
    const timeoutMs = this.opts.startupTimeoutMs ?? 8000;
    this.proc = spawn(this.opts.binaryPath, this.opts.args ?? [], {
      stdio: ["pipe", "pipe", "pipe"],
    });
    // Without these listeners a missing binary or a crashed engine would take the worker down.
    const proc = this.proc;
    const fail = (err: Error) => {
      if (this.proc === proc) this.proc = null;
      const pending = [...this.failures];
      this.failures = [];
      for (const f of pending) f(err);
    };
    proc.on("error", (err) => fail(new Error(`Engine could not start: ${err.message}`)));
    proc.on("exit", (code) => fail(new Error(`Engine process exited (code ${code ?? "unknown"})`)));
    proc.stdin.on("error", () => undefined);
    // Unread stderr would eventually fill its pipe and freeze the engine.
    proc.stderr.resume();
    this.rl = readline.createInterface({ input: this.proc.stdout });

    this.rl.on("line", (line) => {
      if (line.startsWith("id name ")) {
        this.engineName = line.slice(8).trim();
      }
      const current = [...this.waiters];
      for (const w of current) w(line);
    });

    this.send("uci");
    await this.waitFor((l) => l === "uciok", timeoutMs, "UCI handshake timed out");
    this.send("isready");
    await this.waitFor((l) => l === "readyok", timeoutMs, "Engine readyok timed out");
    return { name: this.engineName };
  }

  send(cmd: string): void {
    if (!this.proc || this.proc.killed) {
      throw new Error("UCI process is not running");
    }
    this.proc.stdin.write(`${cmd}\n`);
  }

  async setOption(name: string, value: string | number | boolean): Promise<void> {
    this.send(`setoption name ${name} value ${value}`);
  }

  async analyzeFen(params: {
    fen: string;
    movetimeMs?: number;
    depth?: number;
    multiPv?: number;
    threads?: number;
    hashMb?: number;
    timeoutMs?: number;
  }): Promise<UciGoResult> {
    const started = Date.now();
    if (params.threads) await this.setOption("Threads", params.threads);
    if (params.hashMb) await this.setOption("Hash", params.hashMb);
    if (params.multiPv) await this.setOption("MultiPV", params.multiPv);

    this.send("isready");
    await this.waitFor((l) => l === "readyok", 5000, "Engine readyok timed out");
    this.send(`position fen ${params.fen}`);

    const linesByPv = new Map<number, UciInfoLine>();
    let bestMoveUci: string | null = null;
    let ponderUci: string | null = null;

    const goCmd = params.depth
      ? `go depth ${params.depth}`
      : `go movetime ${params.movetimeMs ?? 800}`;
    const timeoutMs = params.timeoutMs ?? (params.depth ? 60_000 : Math.max(5000, (params.movetimeMs ?? 800) + 4000));

    const listener = (line: string) => {
      const info = parseUciInfoLine(line);
      if (info) {
        linesByPv.set(info.multipv, info);
      }
      if (line.startsWith("bestmove ")) {
        const parts = line.trim().split(/\s+/);
        bestMoveUci = parts[1] && parts[1] !== "(none)" ? parts[1] : null;
        ponderUci = parts[3] ?? null;
      }
    };

    this.waiters.push(listener);
    try {
      this.send(goCmd);
      await this.waitFor((l) => l.startsWith("bestmove "), timeoutMs, "Engine search timed out");
    } finally {
      this.waiters = this.waiters.filter((w) => w !== listener);
    }

    const lines = Array.from(linesByPv.values()).sort((a, b) => a.multipv - b.multipv);
    return {
      bestMoveUci,
      ponderUci,
      lines,
      elapsedMs: Date.now() - started,
    };
  }

  async stopAndQuit(): Promise<void> {
    if (!this.proc) return;
    try {
      this.send("stop");
      this.send("quit");
    } catch {
      // ignore write errors during shutdown
    }
    const proc = this.proc;
    this.proc = null;
    this.rl?.close();
    this.rl = null;
    setTimeout(() => {
      if (!proc.killed) {
        proc.kill("SIGKILL");
      }
    }, 300);
  }

  private waitFor(predicate: (line: string) => boolean, timeoutMs: number, message: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        this.waiters = this.waiters.filter((w) => w !== onLine);
        this.failures = this.failures.filter((f) => f !== onFail);
      };
      const onFail = (err: Error) => {
        cleanup();
        reject(err);
      };
      const timer = setTimeout(() => onFail(new Error(message)), timeoutMs);

      const onLine = (line: string) => {
        if (predicate(line)) {
          cleanup();
          resolve(line);
        }
      };
      this.waiters.push(onLine);
      this.failures.push(onFail);
    });
  }
}
