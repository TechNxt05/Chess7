import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Image,
  Modal,
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
  type ImageSourcePropType,
} from "react-native";
import { getLegalDestsMap, parseFenPieces, toStandardCastlingUci } from "@chess7/chess-engine";
import { useMobileAuth } from "../context/AuthContext";
import { triggerMobileFeedback } from "../lib/mobileSound";
import { getMobileBoardTheme } from "../lib/mobileThemes";

const PIECE_UNICODE: Record<string, string> = {
  wp: "♙",
  wn: "♘",
  wb: "♗",
  wr: "♖",
  wq: "♕",
  wk: "♔",
  bp: "♟",
  bn: "♞",
  bb: "♝",
  br: "♜",
  bq: "♛",
  bk: "♚",
};

const REAL_CHATURANGA_ASSETS: Record<string, ImageSourcePropType> = {
  wk: require("../../assets/pieces/real-chaturanga/wK.png"),
  wq: require("../../assets/pieces/real-chaturanga/wQ.png"),
  wr: require("../../assets/pieces/real-chaturanga/wR.png"),
  wb: require("../../assets/pieces/real-chaturanga/wB.png"),
  wn: require("../../assets/pieces/real-chaturanga/wN.png"),
  wp: require("../../assets/pieces/real-chaturanga/wP.png"),
  bk: require("../../assets/pieces/real-chaturanga/bK.png"),
  bq: require("../../assets/pieces/real-chaturanga/bQ.png"),
  br: require("../../assets/pieces/real-chaturanga/bR.png"),
  bb: require("../../assets/pieces/real-chaturanga/bB.png"),
  bn: require("../../assets/pieces/real-chaturanga/bN.png"),
  bp: require("../../assets/pieces/real-chaturanga/bP.png"),
};

export interface MobileSquareBadge {
  square: string;
  symbol: string;
  bgColor: string;
}

export interface MobilePremove {
  from: string;
  to: string;
  promotion?: "q" | "r" | "b" | "n";
}

interface MobileBoardProps {
  fen: string;
  orientation?: "white" | "black";
  movableColor?: "white" | "black" | "both" | "none";
  dests?: Map<string, string[]>;
  lastMove?: [string, string] | null;
  squareBadge?: MobileSquareBadge | null;
  allowPremove?: boolean;
  premove?: MobilePremove | null;
  onPremove?: (premove: MobilePremove | null) => void;
  /** Squares where the piece chosen from the pocket may be dropped. Tapping one calls onDropSquare. */
  dropSquares?: string[] | null;
  onDropSquare?: (square: string) => void;
  onMove?: (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => void;
}

export function MobileBoard({
  fen,
  orientation = "white",
  movableColor = "both",
  dests,
  lastMove = null,
  squareBadge = null,
  allowPremove = false,
  premove = null,
  onPremove,
  dropSquares = null,
  onDropSquare,
  onMove,
}: MobileBoardProps) {
  const { preferredTheme, preferredPieceSet } = useMobileAuth();
  const theme = getMobileBoardTheme(preferredTheme);
  const useReal3D = preferredPieceSet === "real_chaturanga" || preferredPieceSet === "royal_3d";

  const boardSize = Math.min(useWindowDimensions().width - 32, 420);
  const sqSize = boardSize / 8;
  const flipped = orientation === "black";

  const [selectedSq, setSelectedSq] = useState<string | null>(null);
  const [dragging, setDragging] = useState<{
    from: string;
    pieceKey: string;
    x: number;
    y: number;
  } | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{ from: string; to: string; isPremove?: boolean } | null>(null);

  const pulseAnim = useRef(new Animated.Value(1)).current;

  const lastMoveKey = lastMove?.join("") ?? "";
  useEffect(() => {
    if (!lastMoveKey) return;
    pulseAnim.setValue(0.82);
    Animated.spring(pulseAnim, {
      toValue: 1,
      friction: 6,
      tension: 120,
      useNativeDriver: true,
    }).start();
  }, [lastMoveKey, pulseAnim]);

  // Read straight from the FEN: chess.js refuses positions that are normal in the variants
  // (pockets, no king, a horde of pawns).
  const pieces = useMemo(() => parseFenPieces(fen), [fen]);
  const turn = fen.split(" ")[1] === "b" ? "b" : "w";
  const legal = useMemo(() => dests ?? getLegalDestsMap("standard", fen), [dests, fen]);

  // A new position makes a half-finished selection or promotion choice meaningless.
  useEffect(() => {
    setPendingPromo((p) => (p && !p.isPremove ? null : p));
    setSelectedSq((sq) => (sq && pieces.has(sq) ? sq : null));
  }, [pieces]);

  const isMyTurn =
    movableColor === "both" ||
    (movableColor === "white" && turn === "w") ||
    (movableColor === "black" && turn === "b");

  const legalTargets = useMemo(() => {
    if (!selectedSq || movableColor === "none" || !isMyTurn) return new Set<string>();
    return new Set(legal.get(selectedSq) ?? []);
  }, [legal, isMyTurn, movableColor, selectedSq]);
  const dropTargets = useMemo(() => new Set(dropSquares ?? []), [dropSquares]);

  const canMoveSquare = (sq: string): boolean => {
    if (movableColor === "none") return false;
    const p = pieces.get(sq);
    if (!p) return false;
    if (movableColor === "white" && p.color !== "w") return false;
    if (movableColor === "black" && p.color !== "b") return false;
    return p.color === turn;
  };

  const canPremoveSquare = (sq: string): boolean => {
    if (!allowPremove || movableColor === "none" || movableColor === "both" || isMyTurn) return false;
    const p = pieces.get(sq);
    if (!p) return false;
    if (movableColor === "white") return p.color === "w";
    if (movableColor === "black") return p.color === "b";
    return false;
  };

  const tryCommitMove = (from: string, target: string): boolean => {
    if (!onMove) return false;
    const targets = legal.get(from) ?? [];
    if (!targets.includes(target)) return false;
    // Castling can be played onto the rook too; report the usual king move when there is one.
    const usual = toStandardCastlingUci(fen, `${from}${target}`).slice(2, 4);
    const to = targets.includes(usual) ? usual : target;

    const p = pieces.get(from);
    const isPromo =
      p?.type === "p" && ((p.color === "w" && to[1] === "8") || (p.color === "b" && to[1] === "1"));
    if (isPromo) {
      setPendingPromo({ from, to });
      return true;
    }
    const targetPiece = pieces.get(to);
    triggerMobileFeedback(targetPiece ? "capture" : "move");
    onMove(from, to);
    setSelectedSq(null);
    return true;
  };

  const tryQueuePremove = (from: string, to: string): boolean => {
    if (!allowPremove || !onPremove || from === to) return false;
    const p = pieces.get(from);
    if (!p) return false;
    const isPromo =
      p.type === "p" && ((p.color === "w" && to[1] === "8") || (p.color === "b" && to[1] === "1"));
    if (isPromo) {
      setPendingPromo({ from, to, isPremove: true });
      return true;
    }
    triggerMobileFeedback("move");
    onPremove({ from, to });
    setSelectedSq(null);
    return true;
  };

  const posToSquare = (x: number, y: number): string | null => {
    const col = Math.floor(x / sqSize);
    const row = Math.floor(y / sqSize);
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;
    const fileIdx = flipped ? 7 - col : col;
    const rankNum = flipped ? row + 1 : 8 - row;
    return `${String.fromCharCode(97 + fileIdx)}${rankNum}`;
  };

  const stateRef = useRef({
    selectedSq,
    legalTargets,
    pieces,
    dropTargets,
    onDropSquare,
    posToSquare,
    interactive: movableColor !== "none",
    isMyTurn,
    allowPremove,
    premove,
    onPremove,
    canMoveSquare,
    canPremoveSquare,
    tryCommitMove,
    tryQueuePremove,
  });
  stateRef.current = {
    selectedSq,
    legalTargets,
    pieces,
    dropTargets,
    onDropSquare,
    posToSquare,
    interactive: movableColor !== "none",
    isMyTurn,
    allowPremove,
    premove,
    onPremove,
    canMoveSquare,
    canPremoveSquare,
    tryCommitMove,
    tryQueuePremove,
  };

  const dragStartRef = useRef<{ sq: string | null; x: number; y: number; moved: boolean }>({
    sq: null,
    x: 0,
    y: 0,
    moved: false,
  });

  const panResponder = useRef(
    PanResponder.create({
      // A board nobody can move on should let the page scroll.
      onStartShouldSetPanResponder: () => stateRef.current.interactive,
      onMoveShouldSetPanResponder: () => stateRef.current.interactive,
      // Keep the drag when the surrounding page would like to scroll instead.
      onPanResponderTerminationRequest: () => false,
      onPanResponderTerminate: () => {
        setDragging(null);
        setSelectedSq(null);
      },
      onPanResponderGrant: (evt) => {
        const { locationX, locationY } = evt.nativeEvent;
        // This handler is created once, so everything that changes is read through stateRef.
        const sq = stateRef.current.posToSquare(locationX, locationY);
        dragStartRef.current = { sq, x: locationX, y: locationY, moved: false };
        if (!sq) return;
        const st = stateRef.current;
        // A second tap on a target belongs to the piece already chosen.
        if (st.dropTargets.has(sq) || (st.selectedSq && st.legalTargets.has(sq))) return;
        if (st.canMoveSquare(sq) || st.canPremoveSquare(sq)) {
          const p = st.pieces.get(sq);
          if (p) {
            setSelectedSq(sq);
            setDragging({
              from: sq,
              pieceKey: `${p.color}${p.type}`,
              x: locationX,
              y: locationY,
            });
          }
        }
      },
      onPanResponderMove: (evt) => {
        const { locationX, locationY } = evt.nativeEvent;
        const dx = locationX - dragStartRef.current.x;
        const dy = locationY - dragStartRef.current.y;
        if (Math.hypot(dx, dy) > 8) {
          dragStartRef.current.moved = true;
        }
        setDragging((prev) => (prev ? { ...prev, x: locationX, y: locationY } : null));
      },
      onPanResponderRelease: (evt) => {
        const { locationX, locationY } = evt.nativeEvent;
        const dropSq = stateRef.current.posToSquare(locationX, locationY);
        const startSq = dragStartRef.current.sq;
        const wasDrag = dragStartRef.current.moved;
        setDragging(null);

        const st = stateRef.current;
        if (!dropSq) {
          setSelectedSq(null);
          return;
        }

        if (wasDrag && startSq && startSq !== dropSq) {
          if (st.isMyTurn) {
            if (!st.tryCommitMove(startSq, dropSq)) {
              setSelectedSq(null);
            }
          } else if (st.allowPremove && st.canPremoveSquare(startSq)) {
            st.tryQueuePremove(startSq, dropSq);
          }
          return;
        }

        if (st.dropTargets.has(dropSq)) {
          st.onDropSquare?.(dropSq);
          setSelectedSq(null);
          return;
        }

        const curSelected = st.selectedSq;
        if (st.isMyTurn) {
          if (curSelected && curSelected !== dropSq && st.legalTargets.has(dropSq)) {
            st.tryCommitMove(curSelected, dropSq);
            return;
          }
          if (st.canMoveSquare(dropSq)) {
            setSelectedSq(dropSq);
          } else {
            setSelectedSq(null);
          }
        } else if (st.allowPremove) {
          if (curSelected && curSelected !== dropSq && st.canPremoveSquare(curSelected)) {
            st.tryQueuePremove(curSelected, dropSq);
            return;
          }
          if (st.canPremoveSquare(dropSq)) {
            setSelectedSq(dropSq);
          } else {
            if (st.premove && st.onPremove) {
              st.onPremove(null);
            }
            setSelectedSq(null);
          }
        } else {
          setSelectedSq(null);
        }
      },
    })
  ).current;

  const files = flipped ? ["h", "g", "f", "e", "d", "c", "b", "a"] : ["a", "b", "c", "d", "e", "f", "g", "h"];
  const ranks = flipped ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];

  return (
    <View style={styles.wrapper}>
      <View
        {...panResponder.panHandlers}
        style={[styles.board, { width: boardSize, height: boardSize }]}
      >
        {/* Rows ignore touches: positions must be measured from the board, not from a square. */}
        {ranks.map((rank) => (
          <View key={rank} style={styles.row} pointerEvents="none">
            {files.map((file) => {
              const sq = `${file}${rank}`;
              const fileIdx = file.charCodeAt(0) - 97;
              const isLight = (fileIdx + rank) % 2 === 0;
              const piece = pieces.get(sq);
              const isSelected = selectedSq === sq;
              const isLegal = legalTargets.has(sq) || dropTargets.has(sq);
              const isLast = lastMove?.[0] === sq || lastMove?.[1] === sq;
              const isLastDest = lastMove?.[1] === sq;
              const isPremoveSq = premove?.from === sq || premove?.to === sq;
              const isHiddenWhileDragging = dragging?.from === sq;
              const badge = squareBadge?.square === sq ? squareBadge : null;

              let bg = isLight ? theme.lightSq : theme.darkSq;
              if (isLast) bg = isLight ? "#f6f669" : "#baca2b";
              if (isPremoveSq) bg = isLight ? "#818cf8" : "#4f46e5";
              if (isSelected) bg = "#4ade80";

              const pieceKey = piece ? `${piece.color}${piece.type}` : null;

              return (
                <View
                  key={sq}
                  style={[styles.square, { width: sqSize, height: sqSize, backgroundColor: bg }]}
                >
                  {pieceKey && !isHiddenWhileDragging && (
                    <Animated.View
                      style={
                        isLastDest ? { transform: [{ scale: pulseAnim }] } : undefined
                      }
                    >
                      {useReal3D ? (
                        <Image
                          source={REAL_CHATURANGA_ASSETS[pieceKey]}
                          style={{ width: sqSize * 0.88, height: sqSize * 0.88 }}
                          resizeMode="contain"
                        />
                      ) : (
                        <Text
                          style={[
                            styles.unicodePiece,
                            { fontSize: sqSize * 0.72 },
                            piece?.color === "w" ? styles.whitePiece : styles.blackPiece,
                          ]}
                        >
                          {PIECE_UNICODE[pieceKey]}
                        </Text>
                      )}
                    </Animated.View>
                  )}

                  {isLegal && !piece && (
                    <View
                      style={[
                        styles.dot,
                        { width: sqSize * 0.28, height: sqSize * 0.28, borderRadius: sqSize },
                      ]}
                    />
                  )}
                  {isLegal && piece && (
                    <View
                      style={[
                        styles.captureRing,
                        { width: sqSize * 0.86, height: sqSize * 0.86, borderRadius: sqSize },
                      ]}
                    />
                  )}

                  {badge && (
                    <View
                      style={[
                        styles.badge,
                        {
                          backgroundColor: badge.bgColor,
                          width: Math.max(16, sqSize * 0.36),
                          height: Math.max(16, sqSize * 0.36),
                          borderRadius: sqSize,
                        },
                      ]}
                    >
                      <Text style={styles.badgeText}>{badge.symbol}</Text>
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        ))}

        {dragging && (
          <View
            pointerEvents="none"
            style={[
              styles.floatingPiece,
              {
                width: sqSize * 1.15,
                height: sqSize * 1.15,
                left: dragging.x - (sqSize * 1.15) / 2,
                top: dragging.y - (sqSize * 1.15) / 2,
              },
            ]}
          >
            {useReal3D ? (
              <Image
                source={REAL_CHATURANGA_ASSETS[dragging.pieceKey]}
                style={{ width: sqSize * 1.05, height: sqSize * 1.05 }}
                resizeMode="contain"
              />
            ) : (
              <Text
                style={[
                  styles.unicodePiece,
                  { fontSize: sqSize * 0.88 },
                  dragging.pieceKey.startsWith("w") ? styles.whitePiece : styles.blackPiece,
                ]}
              >
                {PIECE_UNICODE[dragging.pieceKey]}
              </Text>
            )}
          </View>
        )}
      </View>

      <Modal
        visible={Boolean(pendingPromo)}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingPromo(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.promoBox}>
            <Text style={styles.promoTitle}>Promote Pawn To</Text>
            <View style={styles.promoRow}>
              {(["q", "r", "b", "n"] as const).map((role) => (
                <TouchableOpacity
                  key={role}
                  style={styles.promoBtn}
                  onPress={() => {
                    if (pendingPromo) {
                      if (pendingPromo.isPremove && !isMyTurn) {
                        onPremove?.({ from: pendingPromo.from, to: pendingPromo.to, promotion: role });
                      } else if ((legal.get(pendingPromo.from) ?? []).includes(pendingPromo.to)) {
                        onMove?.(pendingPromo.from, pendingPromo.to, role);
                      }
                    }
                    setPendingPromo(null);
                    setSelectedSq(null);
                  }}
                >
                  <Text style={styles.promoBtnText}>{role.toUpperCase()}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { alignItems: "center" },
  board: {
    borderRadius: 10,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
  },
  row: { flexDirection: "row" },
  square: { alignItems: "center", justifyContent: "center", position: "relative" },
  unicodePiece: { lineHeight: undefined, textAlign: "center" },
  whitePiece: {
    color: "#ffffff",
    textShadowColor: "#000000",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  blackPiece: { color: "#0f172a" },
  dot: { backgroundColor: "rgba(15, 23, 42, 0.35)" },
  captureRing: {
    position: "absolute",
    borderWidth: 4,
    borderColor: "rgba(15, 23, 42, 0.38)",
  },
  badge: {
    position: "absolute",
    top: 2,
    right: 2,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 10,
    elevation: 4,
  },
  badgeText: {
    color: "#ffffff",
    fontSize: 10,
    fontWeight: "900",
  },
  floatingPiece: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 20,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.65)",
    justifyContent: "center",
    alignItems: "center",
  },
  promoBox: {
    backgroundColor: "#111722",
    borderRadius: 12,
    padding: 18,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    gap: 12,
  },
  promoTitle: { color: "#f8fafc", fontSize: 15, fontWeight: "700", textAlign: "center" },
  promoRow: { flexDirection: "row", gap: 10 },
  promoBtn: {
    backgroundColor: "#fbbf24",
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  promoBtnText: { color: "#090d16", fontWeight: "800", fontSize: 15 },
});
