import React, { useEffect, useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  FORMAT_RULES,
  type ChessFormatId,
  type GuideTargetArea,
  type GuideTriggerEvent,
} from "@chess7/chess-engine";

const STORAGE_KEY = "chess7_mobile_format_plays_v1";

const AREA_LABELS: Record<GuideTargetArea, string> = {
  board: "Look at the Board",
  pocket: "Look at Your Reserve Pocket",
  brain_picker: "Look at Brain Piece Picker",
  partner_board: "Look at Partner's Board",
  clock: "Look at the Clock",
  controls: "Look at Match Controls",
};

export function MobileFormatRulesAndGuide({
  formatId,
  triggerEvent,
  liveCoachTip,
}: {
  formatId: ChessFormatId;
  triggerEvent?: GuideTriggerEvent | null;
  liveCoachTip?: string | null;
}) {
  const spec = FORMAT_RULES[formatId] ?? FORMAT_RULES.standard;

  const [showRules, setShowRules] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [playCount, setPlayCount] = useState(1);
  const [dismissedTip, setDismissedTip] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        const counts = raw ? (JSON.parse(raw) as Record<string, number>) : {};
        const next = (counts[formatId] ?? 0) + 1;
        counts[formatId] = next;
        await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(counts));
        setPlayCount(next);
        setStepIdx(0);
        setGuideOpen(next <= 5);
      } catch {
        setGuideOpen(true);
      }
    })();
  }, [formatId]);

  const currentStep = spec.onboardingSteps[stepIdx];

  useEffect(() => {
    if (!guideOpen || !currentStep?.autoAdvanceOn || !triggerEvent) return;
    if (triggerEvent === currentStep.autoAdvanceOn) {
      if (stepIdx + 1 < spec.onboardingSteps.length) {
        setStepIdx((s) => s + 1);
      } else {
        setGuideOpen(false);
      }
    }
  }, [guideOpen, currentStep, triggerEvent, stepIdx, spec.onboardingSteps.length]);

  return (
    <View style={styles.wrapper}>
      <TouchableOpacity style={styles.rulesBtn} onPress={() => setShowRules(true)}>
        <Text style={styles.rulesBtnText}>? Rules</Text>
      </TouchableOpacity>

      {playCount <= 5 && liveCoachTip && liveCoachTip !== dismissedTip && (
        <View style={[styles.coachBox, { borderColor: "#38bdf8" }]}>
          <View style={styles.coachHeader}>
            <Text style={[styles.areaBadge, { color: "#38bdf8", backgroundColor: "rgba(56, 189, 248, 0.16)" }]}>
              Live Coach • Game {playCount}/5
            </Text>
            <TouchableOpacity onPress={() => setDismissedTip(liveCoachTip)}>
              <Text style={styles.closeX}>✕</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.coachBody}>{liveCoachTip}</Text>
        </View>
      )}

      {guideOpen && currentStep && (
        <View style={styles.coachBox}>
          <View style={styles.coachHeader}>
            <Text style={styles.areaBadge}>{AREA_LABELS[currentStep.targetArea]}</Text>
            <TouchableOpacity onPress={() => setGuideOpen(false)}>
              <Text style={styles.closeX}>✕</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.coachTitle}>{currentStep.title}</Text>
          <Text style={styles.coachBody}>{currentStep.body}</Text>
          <View style={styles.coachFooter}>
            <Text style={styles.stepMeta}>
              Step {stepIdx + 1}/{spec.onboardingSteps.length} • Game {Math.min(playCount, 5)}/5
            </Text>
            <View style={styles.footerBtns}>
              <TouchableOpacity onPress={() => setGuideOpen(false)} style={styles.skipBtn}>
                <Text style={styles.skipText}>Skip</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  if (stepIdx + 1 < spec.onboardingSteps.length) {
                    setStepIdx((s) => s + 1);
                  } else {
                    setGuideOpen(false);
                  }
                }}
                style={styles.nextBtn}
              >
                <Text style={styles.nextText}>
                  {stepIdx + 1 < spec.onboardingSteps.length ? "Next →" : "Got it"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}

      <Modal visible={showRules} animationType="slide" transparent onRequestClose={() => setShowRules(false)}>
        <View style={styles.backdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>
                  {spec.name} ({spec.players})
                </Text>
                <Text style={styles.modalSub}>{spec.tagline}</Text>
              </View>
              <TouchableOpacity onPress={() => setShowRules(false)}>
                <Text style={styles.closeX}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.modalBody}>
              <View style={styles.sectionBox}>
                <Text style={styles.sectionHead}>OBJECTIVE</Text>
                <Text style={styles.sectionText}>{spec.objective}</Text>
              </View>

              <View style={styles.sectionBox}>
                <Text style={styles.sectionHead}>KEY RULES</Text>
                {spec.keyRules.map((r) => (
                  <Text key={r} style={styles.bullet}>
                    • {r}
                  </Text>
                ))}
              </View>

              {spec.edgeCases.length > 0 && (
                <View style={styles.sectionBox}>
                  <Text style={styles.sectionHead}>EDGE CASES</Text>
                  {spec.edgeCases.map((e) => (
                    <Text key={e} style={styles.bullet}>
                      • {e}
                    </Text>
                  ))}
                </View>
              )}

              <View style={styles.sectionBox}>
                <Text style={styles.sectionHead}>WIN &amp; DRAW CONDITIONS</Text>
                {spec.winConditions.map((w) => (
                  <Text key={w} style={styles.bullet}>
                    ✓ {w}
                  </Text>
                ))}
                {spec.drawConditions.map((d) => (
                  <Text key={d} style={styles.bullet}>
                    = {d}
                  </Text>
                ))}
              </View>

              <TouchableOpacity
                style={styles.replayBtn}
                onPress={() => {
                  setStepIdx(0);
                  setGuideOpen(true);
                  setShowRules(false);
                }}
              >
                <Text style={styles.replayText}>Replay Interactive Guide</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 8 },
  rulesBtn: {
    alignSelf: "flex-start",
    backgroundColor: "rgba(56, 189, 248, 0.16)",
    borderColor: "rgba(56, 189, 248, 0.4)",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  rulesBtnText: { color: "#7dd3fc", fontSize: 11, fontWeight: "800" },
  coachBox: {
    backgroundColor: "#0f172a",
    borderColor: "#fbbf24",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  coachHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  areaBadge: {
    color: "#fbbf24",
    fontSize: 10,
    fontWeight: "900",
    backgroundColor: "rgba(250, 204, 21, 0.15)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  closeX: { color: "#94a3b8", fontSize: 16, fontWeight: "800", paddingHorizontal: 4 },
  coachTitle: { color: "#f8fafc", fontSize: 13, fontWeight: "900" },
  coachBody: { color: "#cbd5e1", fontSize: 12, lineHeight: 17 },
  coachFooter: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 },
  stepMeta: { color: "#94a3b8", fontSize: 10, fontWeight: "700" },
  footerBtns: { flexDirection: "row", gap: 8, alignItems: "center" },
  skipBtn: { paddingHorizontal: 8, paddingVertical: 5 },
  skipText: { color: "#94a3b8", fontSize: 11, fontWeight: "700" },
  nextBtn: { backgroundColor: "#fbbf24", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  nextText: { color: "#090d16", fontSize: 11, fontWeight: "900" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.75)", justifyContent: "flex-end" },
  modalCard: {
    backgroundColor: "#0f172a",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: "86%",
    borderTopWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.08)",
  },
  modalTitle: { color: "#f8fafc", fontSize: 16, fontWeight: "900" },
  modalSub: { color: "#94a3b8", fontSize: 11, marginTop: 2 },
  modalBody: { padding: 16, gap: 10 },
  sectionBox: {
    backgroundColor: "#111827",
    borderRadius: 12,
    padding: 12,
    gap: 5,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  sectionHead: { color: "#fbbf24", fontSize: 10, fontWeight: "900" },
  sectionText: { color: "#f8fafc", fontSize: 12 },
  bullet: { color: "#cbd5e1", fontSize: 12, lineHeight: 17 },
  replayBtn: { backgroundColor: "#fbbf24", borderRadius: 10, paddingVertical: 11, alignItems: "center" },
  replayText: { color: "#090d16", fontSize: 12, fontWeight: "900" },
});
