import { Chess } from "chess.js";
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
}

export interface MoveTree {
  rootId: string;
  nodes: Record<string, TreeNode>;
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

export function createMoveTreeFromMoves(
  initialFen: string = INITIAL_STANDARD_FEN,
  moves: Array<Pick<Chess7MoveRecord, "from" | "to" | "promotion" | "san" | "fenAfter">> = []
): MoveTree {
  const rootId = "root";
  const nodes: Record<string, TreeNode> = {
    [rootId]: {
      id: rootId,
      ply: 0,
      moveNumber: 0,
      color: "b",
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
    const mv = moves[i];
    const id = `n-${i + 1}`;
    const ply = i + 1;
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
    nodes[parentId].children.push(id);
    parentId = id;
  }

  return { rootId, nodes };
}

export function addOrFollowMove(
  tree: MoveTree,
  currentNodeId: string,
  move: { from: string; to: string; promotion?: "q" | "r" | "b" | "n" }
): { tree: MoveTree; nodeId: string; created: boolean } | null {
  const parent = tree.nodes[currentNodeId];
  if (!parent) return null;

  // Check if this move already exists as a branch from currentNodeId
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
    const next = tree.nodes[cur.children[0]];
    if (!next) break;
    suffix.push(next);
    cur = next;
  }
  return [...prefix, ...suffix];
}

export function getLastNodeInLine(tree: MoveTree, startNodeId: string): string {
  let curId = startNodeId;
  while (tree.nodes[curId]?.children.length) {
    curId = tree.nodes[curId].children[0];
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
      const node: TreeNode = tree.nodes[curId];
      if (node.id !== tree.rootId) {
        lineNodes.push(node);
      }
      // Alternative branches (children[1..n]) open their own rows underneath
      for (let i = 1; i < node.children.length; i++) {
        deferredBranches.push({ nodeId: node.children[i], depth: depth + 1 });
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
      const palette = BRANCH_COLORS[colorCounter % BRANCH_COLORS.length];
      colorCounter++;
      collectLine(br.nodeId, br.depth, false, palette.hex, palette.brush);
    }
  }

  collectLine(tree.rootId, 0, true, "#e2e8f0", "green");
  return rows;
}

export function exportMoveTreeToPgn(tree: MoveTree): string {
  function serializeFrom(nodeId: string, forceMoveNum: boolean): string {
    const node = tree.nodes[nodeId];
    if (!node || node.children.length === 0) return "";
    const parts: string[] = [];
    const mainChild = tree.nodes[node.children[0]];
    if (!mainChild) return "";

    if (mainChild.color === "w") {
      parts.push(`${mainChild.moveNumber}. ${mainChild.san}`);
    } else if (forceMoveNum) {
      parts.push(`${mainChild.moveNumber}... ${mainChild.san}`);
    } else {
      parts.push(mainChild.san);
    }

    for (let i = 1; i < node.children.length; i++) {
      const alt = tree.nodes[node.children[i]];
      if (!alt) continue;
      const altPrefix = `${alt.moveNumber}${alt.color === "w" ? "." : "..."} ${alt.san}`;
      const altTail = serializeFrom(alt.id, alt.color === "w" ? false : true);
      parts.push(`(${altTail ? `${altPrefix} ${altTail}` : altPrefix})`);
    }

    const cont = serializeFrom(mainChild.id, node.children.length > 1);
    if (cont) parts.push(cont);
    return parts.join(" ");
  }

  return serializeFrom(tree.rootId, true).trim();
}
