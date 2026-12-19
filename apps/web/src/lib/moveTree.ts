import { Chess } from "chess.js";
import { parsePgn, type ChildNode, type PgnNodeData } from "chessops/pgn";
import type { Chess7MoveRecord } from "@chess7/chess-engine";

export interface TreeNode {
  id: string;
  ply: number;
  moveNumber: number;
  color: "w" | "b";
  san: string;
  from: string;
  to: string;
  uci: string;
  promotion?: "q" | "r" | "b" | "n";
  fenAfter: string;
  parentId: string | null;
  children: string[];
  comment?: string;
  startingComments?: string[];
  nags?: number[];
  classification?: string;
}

export interface MoveTree {
  rootId: string;
  nodes: Record<string, TreeNode>;
  headers?: Record<string, string>;
  variant?: string;
  result?: string;
}

export interface BranchRow {
  id: string;
  depth: number;
  isMainLine: boolean;
  branchColor: string;
  arrowBrush: "green" | "blue" | "yellow" | "red";
  nodes: TreeNode[];
}

const BRANCH_COLORS: Array<{ hex: string; brush: "blue" | "yellow" | "red" }> = [
  { hex: "#38bdf8", brush: "blue" },
  { hex: "#fbbf24", brush: "yellow" },
  { hex: "#fb7185", brush: "red" },
  { hex: "#a78bfa", brush: "blue" },
  { hex: "#34d399", brush: "blue" },
];

export const INITIAL_STANDARD_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const CLASSIFICATION_TO_NAG: Record<string, number> = {
  GREAT: 1,
  MISTAKE: 2,
  BRILLIANT: 3,
  BLUNDER: 4,
  INTERESTING: 5,
  INACCURACY: 6,
};

const NAG_TO_CLASSIFICATION: Record<number, string> = {
  1: "GREAT",
  2: "MISTAKE",
  3: "BRILLIANT",
  4: "BLUNDER",
  5: "INTERESTING",
  6: "INACCURACY",
};

export function createMoveTreeFromMoves(
  initialFen: string = INITIAL_STANDARD_FEN,
  moves: Array<Pick<Chess7MoveRecord, "from" | "to" | "promotion" | "san" | "fenAfter">> = [],
  meta?: { headers?: Record<string, string>; variant?: string; result?: string }
): MoveTree {
  const rootId = "root";
  const fenTurn = initialFen.split(" ")[1] === "b" ? "w" : "b"; // parent color before first move
  const fullMoveNum = Math.max(1, Number(initialFen.split(" ")[5]) || 1);
  const startPly = fenTurn === "w" ? (fullMoveNum - 1) * 2 + 1 : (fullMoveNum - 1) * 2;

  const nodes: Record<string, TreeNode> = {
    [rootId]: {
      id: rootId,
      ply: startPly,
      moveNumber: fullMoveNum - 1,
      color: fenTurn,
      san: "start",
      from: "",
      to: "",
      uci: "",
      fenAfter: initialFen,
      parentId: null,
      children: [],
    },
  };

  let parentId = rootId;
  for (let i = 0; i < moves.length; i++) {
    const mv = moves[i]!;
    const id = `n-${i + 1}`;
    const ply = startPly + i + 1;
    const color: "w" | "b" = ply % 2 === 1 ? "w" : "b";
    const moveNumber = Math.ceil(ply / 2);
    nodes[id] = {
      id,
      ply,
      moveNumber,
      color,
      san: mv.san,
      from: mv.from,
      to: mv.to,
      uci: `${mv.from}${mv.to}${mv.promotion ?? ""}`,
      promotion: mv.promotion as "q" | "r" | "b" | "n" | undefined,
      fenAfter: mv.fenAfter,
      parentId,
      children: [],
    };
    nodes[parentId]!.children.push(id);
    parentId = id;
  }

  return {
    rootId,
    nodes,
    headers: meta?.headers,
    variant: meta?.variant,
    result: meta?.result,
  };
}

export function addOrFollowMove(
  tree: MoveTree,
  currentNodeId: string,
  move: { from: string; to: string; promotion?: "q" | "r" | "b" | "n" }
): { tree: MoveTree; nodeId: string; created: boolean } | null {
  const parent = tree.nodes[currentNodeId];
  if (!parent) return null;

  const existingId = parent.children.find((cid) => {
    const c = tree.nodes[cid];
    return (
      c &&
      c.from === move.from &&
      c.to === move.to &&
      (c.promotion ?? undefined) === (move.promotion ?? undefined)
    );
  });
  if (existingId) {
    return { tree, nodeId: existingId, created: false };
  }

  const chess = new Chess(parent.fenAfter);
  let played;
  try {
    played = chess.move({
      from: move.from,
      to: move.to,
      promotion: move.promotion,
    });
  } catch {
    return null;
  }
  if (!played) return null;

  const ply = parent.ply + 1;
  const newId = `n-${ply}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const newNode: TreeNode = {
    id: newId,
    ply,
    moveNumber: Math.ceil(ply / 2),
    color: ply % 2 === 1 ? "w" : "b",
    san: played.san,
    from: played.from,
    to: played.to,
    uci: `${played.from}${played.to}${played.promotion ?? ""}`,
    promotion: played.promotion as "q" | "r" | "b" | "n" | undefined,
    fenAfter: chess.fen(),
    parentId: currentNodeId,
    children: [],
  };

  return {
    tree: {
      ...tree,
      rootId: tree.rootId,
      nodes: {
        ...tree.nodes,
        [currentNodeId]: {
          ...parent,
          children: [...parent.children, newId],
        },
        [newId]: newNode,
      },
    },
    nodeId: newId,
    created: true,
  };
}

export function updateNodeAnnotation(
  tree: MoveTree,
  nodeId: string,
  patch: { comment?: string; nags?: number[]; classification?: string }
): MoveTree {
  const node = tree.nodes[nodeId];
  if (!node) return tree;
  return {
    ...tree,
    nodes: {
      ...tree.nodes,
      [nodeId]: {
        ...node,
        ...(patch.comment !== undefined ? { comment: patch.comment } : {}),
        ...(patch.nags !== undefined ? { nags: patch.nags } : {}),
        ...(patch.classification !== undefined ? { classification: patch.classification } : {}),
      },
    },
  };
}

export function getPathToNode(tree: MoveTree, nodeId: string): TreeNode[] {
  const path: TreeNode[] = [];
  let cur: TreeNode | undefined = tree.nodes[nodeId];
  while (cur && cur.id !== tree.rootId) {
    path.unshift(cur);
    cur = cur.parentId ? tree.nodes[cur.parentId] : undefined;
  }
  return path;
}

export function getLineFromNode(tree: MoveTree, nodeId: string): TreeNode[] {
  const prefix = getPathToNode(tree, nodeId);
  const suffix: TreeNode[] = [];
  let cur = tree.nodes[nodeId];
  while (cur && cur.children.length > 0) {
    const next = tree.nodes[cur.children[0]!];
    if (!next) break;
    suffix.push(next);
    cur = next;
  }
  return [...prefix, ...suffix];
}

export function getLastNodeInLine(tree: MoveTree, startNodeId: string): string {
  let curId = startNodeId;
  while (tree.nodes[curId]?.children.length) {
    curId = tree.nodes[curId]!.children[0]!;
  }
  return curId;
}

export function toMoveRecords(nodes: TreeNode[]): Chess7MoveRecord[] {
  return nodes.map((n) => ({
    ply: n.ply,
    moveNumber: n.moveNumber,
    color: n.color,
    san: n.san,
    uci: n.uci,
    from: n.from,
    to: n.to,
    promotion: n.promotion,
    fenAfter: n.fenAfter,
    whiteTimeMs: 0,
    blackTimeMs: 0,
    timeSpentMs: 1000,
    flags: "",
    isCheck: n.san.includes("+") || n.san.includes("#"),
    isCheckmate: n.san.includes("#"),
    timestamp: 0,
  }));
}

export function getTreeRows(tree: MoveTree): BranchRow[] {
  const rows: BranchRow[] = [];
  let colorCounter = 0;

  function collectLine(
    startId: string,
    depth: number,
    isMainLine: boolean,
    colorHex: string,
    arrowBrush: "green" | "blue" | "yellow" | "red"
  ) {
    const lineNodes: TreeNode[] = [];
    const deferredBranches: Array<{ nodeId: string; depth: number }> = [];

    let curId: string | undefined = startId;
    while (curId && tree.nodes[curId]) {
      const node: TreeNode = tree.nodes[curId]!;
      if (node.id !== tree.rootId) {
        lineNodes.push(node);
      }
      for (let i = 1; i < node.children.length; i++) {
        deferredBranches.push({ nodeId: node.children[i]!, depth: depth + 1 });
      }
      curId = node.children[0];
    }

    rows.push({
      id: `row-${startId}`,
      depth,
      isMainLine,
      branchColor: colorHex,
      arrowBrush,
      nodes: lineNodes,
    });

    for (const br of deferredBranches) {
      const palette = BRANCH_COLORS[colorCounter % BRANCH_COLORS.length]!;
      colorCounter++;
      collectLine(br.nodeId, br.depth, false, palette.hex, palette.brush);
    }
  }

  collectLine(tree.rootId, 0, true, "#e2e8f0", "green");
  return rows;
}

function formatNodeAnnotations(
  node: TreeNode,
  classificationsByPly?: Record<number, string>
): string[] {
  const out: string[] = [];

  if (node.startingComments) {
    for (const sc of node.startingComments) {
      const clean = sc.replace(/[{}]/g, "").trim();
      if (clean) out.push(`{${clean}}`);
    }
  }

  const cls = node.classification ?? classificationsByPly?.[node.ply];
  const nags = new Set<number>(node.nags ?? []);
  if (cls && CLASSIFICATION_TO_NAG[cls]) {
    nags.add(CLASSIFICATION_TO_NAG[cls]!);
  }
  for (const nag of Array.from(nags).sort((a, b) => a - b)) {
    out.push(`$${nag}`);
  }

  const commentParts: string[] = [];
  if (cls && !CLASSIFICATION_TO_NAG[cls]) {
    commentParts.push(`[%cls ${cls}]`);
  }
  if (node.comment?.trim()) {
    commentParts.push(node.comment.replace(/[{}]/g, "").trim());
  }
  if (commentParts.length > 0) {
    out.push(`{${commentParts.join(" ")}}`);
  }

  return out;
}

export function exportMoveTreeToPgn(
  tree: MoveTree,
  opts?: {
    includeHeaders?: boolean;
    classificationsByPly?: Record<number, string>;
  }
): string {
  const root = tree.nodes[tree.rootId];
  const includeHeaders = opts?.includeHeaders ?? true;
  const result = tree.result ?? tree.headers?.["Result"] ?? "*";

  function serializeFrom(nodeId: string, forceMoveNum: boolean): string {
    const node = tree.nodes[nodeId];
    if (!node || node.children.length === 0) return "";
    const parts: string[] = [];
    const mainChild = tree.nodes[node.children[0]!];
    if (!mainChild) return "";

    if (mainChild.color === "w") {
      parts.push(`${mainChild.moveNumber}. ${mainChild.san}`);
    } else if (forceMoveNum) {
      parts.push(`${mainChild.moveNumber}... ${mainChild.san}`);
    } else {
      parts.push(mainChild.san);
    }

    parts.push(...formatNodeAnnotations(mainChild, opts?.classificationsByPly));

    for (let i = 1; i < node.children.length; i++) {
      const alt = tree.nodes[node.children[i]!];
      if (!alt) continue;
      const altMoveToken = `${alt.moveNumber}${alt.color === "w" ? "." : "..."} ${alt.san}`;
      const altAnns = formatNodeAnnotations(alt, opts?.classificationsByPly);
      const altTail = serializeFrom(alt.id, false);
      const inner = [altMoveToken, ...altAnns, altTail].filter(Boolean).join(" ");
      parts.push(`(${inner})`);
    }

    const needForceAfter = node.children.length > 1 || Boolean(mainChild.comment);
    const cont = serializeFrom(mainChild.id, needForceAfter);
    if (cont) parts.push(cont);
    return parts.join(" ");
  }

  const moveText = serializeFrom(tree.rootId, true).trim();
  const body = moveText ? `${moveText} ${result}` : result;

  if (!includeHeaders) return moveText;

  const headers: Record<string, string> = {
    Event: "Chess7 Analysis",
    Site: "Chess7",
    Date: new Date().toISOString().slice(0, 10).replace(/-/g, "."),
    White: "White",
    Black: "Black",
    Result: result,
    ...(tree.headers ?? {}),
  };

  if (root && root.fenAfter !== INITIAL_STANDARD_FEN) {
    headers["SetUp"] = "1";
    headers["FEN"] = root.fenAfter;
  }
  if (tree.variant && tree.variant.toLowerCase() !== "standard") {
    headers["Variant"] = tree.variant;
  }

  const headerLines = Object.entries(headers).map(
    ([k, v]) => `[${k} "${String(v).replace(/"/g, '\\"')}"]`
  );

  return `${headerLines.join("\n")}\n\n${body}`.trim();
}

export function importPgnToMoveTree(rawPgn: string): MoveTree | null {
  const trimmed = rawPgn.trim();
  if (!trimmed) return null;

  const games = parsePgn(trimmed);
  const game = games[0];
  if (!game) return null;

  const headers: Record<string, string> = {};
  for (const [k, v] of game.headers.entries()) {
    headers[k] = v;
  }

  const initialFen = headers["FEN"]?.trim() || INITIAL_STANDARD_FEN;
  const variant = headers["Variant"]?.trim();
  const result = headers["Result"]?.trim() || "*";

  const tree = createMoveTreeFromMoves(initialFen, [], {
    headers,
    variant,
    result,
  });

  let seq = 0;

  function walkChildren(parentId: string, children: ChildNode<PgnNodeData>[]) {
    const parent = tree.nodes[parentId];
    if (!parent) return;

    for (const child of children) {
      const data = child.data;
      const chess = new Chess(parent.fenAfter);
      let played = null;
      try {
        played = chess.move(data.san);
      } catch {
        played = null;
      }
      if (!played) continue;

      seq++;
      const ply = parent.ply + 1;
      const id = `imp-${ply}-${seq}`;

      const rawComments = data.comments ?? [];
      let classification: string | undefined;
      const cleanedComments: string[] = [];

      for (const c of rawComments) {
        const clsMatch = c.match(/\[%cls\s+([A-Z0-9_]+)\]/);
        if (clsMatch?.[1]) {
          classification = clsMatch[1];
        }
        const stripped = c.replace(/\[%cls\s+[A-Z0-9_]+\]/g, "").trim();
        if (stripped) cleanedComments.push(stripped);
      }

      const nags = data.nags ? [...data.nags] : undefined;
      if (!classification && nags) {
        for (const nag of nags) {
          if (NAG_TO_CLASSIFICATION[nag]) {
            classification = NAG_TO_CLASSIFICATION[nag];
            break;
          }
        }
      }

      const node: TreeNode = {
        id,
        ply,
        moveNumber: Math.ceil(ply / 2),
        color: ply % 2 === 1 ? "w" : "b",
        san: played.san,
        from: played.from,
        to: played.to,
        uci: `${played.from}${played.to}${played.promotion ?? ""}`,
        promotion: played.promotion as "q" | "r" | "b" | "n" | undefined,
        fenAfter: chess.fen(),
        parentId,
        children: [],
        ...(cleanedComments.length > 0 ? { comment: cleanedComments.join(" ") } : {}),
        ...(data.startingComments?.length ? { startingComments: [...data.startingComments] } : {}),
        ...(nags?.length ? { nags } : {}),
        ...(classification ? { classification } : {}),
      };

      tree.nodes[id] = node;
      parent.children.push(id);

      if (child.children.length > 0) {
        walkChildren(id, child.children);
      }
    }
  }

  walkChildren(tree.rootId, game.moves.children);
  return tree;
}
