import React, { useMemo, useState } from "react";
import {
  Modal,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

export interface MobileShareMove {
  ply: number;
  color: "w" | "b";
  san: string;
  whiteTimeMs?: number;
  blackTimeMs?: number;
}

export interface MobileShareModalProps {
  visible: boolean;
  onClose: () => void;
  shareUrl: string;
  fen: string;
  whiteName: string;
  blackName: string;
  result?: string;
  variant?: string;
  moves?: MobileShareMove[];
  currentPly?: number;
}

function fmtClk(ms?: number): string | null {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) return null;
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

export function MobileShareModal({
  visible,
  onClose,
  shareUrl,
  fen,
  whiteName,
  blackName,
  result = "*",
  variant = "standard",
  moves = [],
  currentPly = 0,
}: MobileShareModalProps) {
  const [tab, setTab] = useState<"pgn" | "embed">("pgn");
  const [linkAtMove, setLinkAtMove] = useState(false);
  const [includeClk, setIncludeClk] = useState(true);

  const effectiveUrl = useMemo(() => {
    if (!linkAtMove || currentPly <= 0) return shareUrl;
    const sep = shareUrl.includes("?") ? "&" : "?";
    return `${shareUrl}${sep}ply=${currentPly}`;
  }, [shareUrl, linkAtMove, currentPly]);

  const pgnText = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, ".");
    const headers = [
      `[Event "Chess7 Match"]`,
      `[Site "https://chess7-one.vercel.app"]`,
      `[Date "${today}"]`,
      `[White "${whiteName}"]`,
      `[Black "${blackName}"]`,
      `[Result "${result}"]`,
      variant && variant !== "standard" ? `[Variant "${variant}"]` : null,
    ]
      .filter(Boolean)
      .join("\n");

    const bodyParts: string[] = [];
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      const moveNum = Math.floor(i / 2) + 1;
      const prefix = m.color === "w" ? `${moveNum}. ` : i === 0 ? `${moveNum}... ` : "";
      const clk = includeClk
        ? fmtClk(m.color === "w" ? m.whiteTimeMs : m.blackTimeMs)
        : null;
      bodyParts.push(`${prefix}${m.san}${clk ? ` {[%clk ${clk}]}` : ""}`);
    }
    bodyParts.push(result);
    return `${headers}\n\n${bodyParts.join(" ")}`;
  }, [whiteName, blackName, result, variant, moves, includeClk]);

  const embedSnippet = useMemo(() => {
    const encoded = encodeURIComponent(pgnText);
    return `<iframe src="https://chess7-one.vercel.app/analysis?pgn=${encoded}" width="600" height="460" frameborder="0" allowfullscreen></iframe>`;
  }, [pgnText]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Share Match</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.body}>
            <View style={styles.urlCard}>
              <Text style={styles.label}>DIRECT MATCH LINK</Text>
              <Text selectable numberOfLines={2} style={styles.monoBox}>
                {effectiveUrl}
              </Text>
              {currentPly > 0 && (
                <View style={styles.switchRow}>
                  <Text style={styles.switchLabel}>Link at move #{currentPly}</Text>
                  <Switch
                    value={linkAtMove}
                    onValueChange={setLinkAtMove}
                    thumbColor="#fbbf24"
                  />
                </View>
              )}
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() =>
                  void Share.share({
                    title: `${whiteName} vs ${blackName} on Chess7`,
                    message: `${whiteName} vs ${blackName} — ${effectiveUrl}`,
                  })
                }
              >
                <Text style={styles.primaryBtnText}>Share Link</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.tabRow}>
              <TouchableOpacity
                style={[styles.tabBtn, tab === "pgn" && styles.tabBtnActive]}
                onPress={() => setTab("pgn")}
              >
                <Text style={[styles.tabText, tab === "pgn" && styles.tabTextActive]}>
                  PGN &amp; FEN
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.tabBtn, tab === "embed" && styles.tabBtnActive]}
                onPress={() => setTab("embed")}
              >
                <Text style={[styles.tabText, tab === "embed" && styles.tabTextActive]}>
                  Embed
                </Text>
              </TouchableOpacity>
            </View>

            {tab === "pgn" ? (
              <View style={styles.card}>
                <Text style={styles.label}>CURRENT FEN</Text>
                <Text selectable style={styles.monoBox}>
                  {fen}
                </Text>
                <View style={styles.switchRow}>
                  <Text style={styles.switchLabel}>Include clock timestamps ([%clk])</Text>
                  <Switch
                    value={includeClk}
                    onValueChange={setIncludeClk}
                    thumbColor="#fbbf24"
                  />
                </View>
                <Text style={styles.label}>PGN</Text>
                <Text selectable style={[styles.monoBox, { maxHeight: 140 }]}>
                  {pgnText}
                </Text>
                <TouchableOpacity
                  style={styles.secondaryBtn}
                  onPress={() =>
                    void Share.share({
                      title: `${whiteName} vs ${blackName} PGN`,
                      message: pgnText,
                    })
                  }
                >
                  <Text style={styles.secondaryBtnText}>Share / Copy PGN</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.card}>
                <Text style={styles.label}>HTML IFRAME EMBED</Text>
                <Text selectable style={styles.monoBox}>
                  {embedSnippet}
                </Text>
                <TouchableOpacity
                  style={styles.secondaryBtn}
                  onPress={() =>
                    void Share.share({
                      title: "Chess7 Embed Code",
                      message: embedSnippet,
                    })
                  }
                >
                  <Text style={styles.secondaryBtnText}>Share / Copy Embed</Text>
                </TouchableOpacity>
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.72)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: "#0f172a",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: "88%",
    borderTopWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.08)",
  },
  title: { color: "#f8fafc", fontSize: 16, fontWeight: "900" },
  closeBtn: { padding: 4 },
  closeText: { color: "#94a3b8", fontSize: 18, fontWeight: "800" },
  body: { padding: 16, gap: 12 },
  urlCard: {
    backgroundColor: "#111827",
    borderRadius: 12,
    padding: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  card: {
    backgroundColor: "#111827",
    borderRadius: 12,
    padding: 12,
    gap: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  label: { color: "#fbbf24", fontSize: 10, fontWeight: "800", letterSpacing: 0.8 },
  monoBox: {
    backgroundColor: "#090d16",
    color: "#cbd5e1",
    fontSize: 11,
    padding: 10,
    borderRadius: 8,
  },
  switchRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  switchLabel: { color: "#e2e8f0", fontSize: 12, fontWeight: "600" },
  tabRow: { flexDirection: "row", gap: 8 },
  tabBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.06)",
    alignItems: "center",
  },
  tabBtnActive: { backgroundColor: "#fbbf24" },
  tabText: { color: "#cbd5e1", fontSize: 12, fontWeight: "800" },
  tabTextActive: { color: "#090d16" },
  primaryBtn: {
    backgroundColor: "#fbbf24",
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: "center",
  },
  primaryBtnText: { color: "#090d16", fontSize: 13, fontWeight: "900" },
  secondaryBtn: {
    backgroundColor: "rgba(56, 189, 248, 0.16)",
    borderColor: "rgba(56, 189, 248, 0.4)",
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: "center",
  },
  secondaryBtnText: { color: "#7dd3fc", fontSize: 12, fontWeight: "800" },
});
