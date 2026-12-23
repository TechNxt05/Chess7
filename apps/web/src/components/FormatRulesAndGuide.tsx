"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  FORMAT_RULES,
  type ChessFormatId,
  type GuideTargetArea,
  type GuideTriggerEvent,
} from "@chess7/chess-engine";
import { BookOpen, ChevronRight, HelpCircle, Sparkles, X } from "lucide-react";

const COACH_SLOT_ID = "coach-slot";

/** Marks the place on a game page where the first-games coaching cards appear. */
export function CoachSlot() {
  return <div id={COACH_SLOT_ID} className="mx-auto w-full max-w-[520px] empty:hidden" />;
}

const STORAGE_KEY = "chess7_format_plays_v1";

const AREA_LABELS: Record<GuideTargetArea, string> = {
  board: "Look at the Board",
  pocket: "Look at Your Reserve Pocket",
  brain_picker: "Look at the Brain Piece Picker",
  partner_board: "Look at Partner's Board",
  clock: "Look at the Clock",
  controls: "Look at Match Controls",
};

function readPlayCounts(): Record<string, number> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

export function FormatRulesAndGuide({
  formatId,
  triggerEvent,
  liveCoachTip,
  compact = false,
}: {
  formatId: ChessFormatId;
  triggerEvent?: GuideTriggerEvent | null;
  liveCoachTip?: string | null;
  compact?: boolean;
}) {
  const spec = FORMAT_RULES[formatId] ?? FORMAT_RULES.standard;

  const [showRulesModal, setShowRulesModal] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [playCount, setPlayCount] = useState(1);
  const [dismissedTip, setDismissedTip] = useState<string | null>(null);

  // Increment play count once per format session; auto-show guide for first 5 plays
  useEffect(() => {
    const counts = readPlayCounts();
    const prev = counts[formatId] ?? 0;
    const next = prev + 1;
    counts[formatId] = next;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(counts));
    } catch {
      // ignore
    }
    setPlayCount(next);
    setStepIdx(0);
    setGuideOpen(next <= 5);
  }, [formatId]);

  const currentStep = spec.onboardingSteps[stepIdx];

  // Auto-advance when the user performs the instructed action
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

  // The cards go where the page put <CoachSlot />: floating ones covered buttons during play.
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById(COACH_SLOT_ID)), []);

  return (
    <>
      {/* ? Rules Button */}
      <button
        type="button"
        onClick={() => setShowRulesModal(true)}
        title={`View ${spec.name} rules`}
        className={`inline-flex items-center gap-1 rounded-lg border border-cyan-400/30 bg-cyan-500/10 font-bold text-cyan-200 hover:bg-cyan-500/20 ${
          compact ? "px-2 py-1 text-[11px]" : "px-2.5 py-1.5 text-xs"
        }`}
      >
        <HelpCircle className="h-3.5 w-3.5" />
        <span>Rules</span>
      </button>

      {slot &&
        createPortal(
          <>
            {/* First-5-Plays Live Event Tip */}
            {!guideOpen && playCount <= 5 && liveCoachTip && liveCoachTip !== dismissedTip && (
              <div className="rounded-2xl border border-cyan-400/50 bg-slate-950/95 p-3">
                <div className="flex items-start justify-between gap-2">
                  <span className="rounded-full bg-cyan-400/20 px-2 py-0.5 text-[10px] font-black text-cyan-300">
                    Live Coach • Game {playCount}/5
                  </span>
                  <button
                    type="button"
                    onClick={() => setDismissedTip(liveCoachTip)}
                    aria-label="Close tip"
                    className="text-slate-400 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] font-semibold leading-relaxed text-slate-100">
                  {liveCoachTip}
                </p>
              </div>
            )}

            {/* First-5-Plays Interactive Coach Box */}
            {guideOpen && currentStep && (
              <div className="rounded-2xl border border-amber-400/50 bg-slate-950/95 p-3.5">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-black text-amber-300">
                    <Sparkles className="h-3 w-3" />
                    {AREA_LABELS[currentStep.targetArea]}
                  </span>
                  <button
                    type="button"
                    onClick={() => setGuideOpen(false)}
                    className="text-slate-400 hover:text-white"
                    aria-label="Close guide"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="text-xs font-black text-white">{currentStep.title}</div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-300">{currentStep.body}</p>

                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold text-slate-400">
                    Step {stepIdx + 1}/{spec.onboardingSteps.length} • Game {Math.min(playCount, 5)}/5
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setGuideOpen(false)}
                      className="rounded-lg px-2 py-1 text-[10px] font-bold text-slate-400 hover:text-white"
                    >
                      Skip
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (stepIdx + 1 < spec.onboardingSteps.length) {
                          setStepIdx((s) => s + 1);
                        } else {
                          setGuideOpen(false);
                        }
                      }}
                      className="inline-flex items-center gap-0.5 rounded-lg bg-amber-400 px-2.5 py-1 text-[10px] font-black text-slate-950 hover:bg-amber-300"
                    >
                      {stepIdx + 1 < spec.onboardingSteps.length ? "Next" : "Got it"}
                      <ChevronRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>,
          slot
        )}

      {/* Full Format Rules Modal */}
      {showRulesModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 backdrop-blur-sm sm:items-center">
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-white/15 bg-slate-950 p-5 shadow-2xl">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-amber-300" />
                  <h2 className="text-base font-black text-white">{spec.name}</h2>
                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-cyan-300">
                    {spec.players}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-400">{spec.tagline}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowRulesModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="rounded-xl border border-amber-400/25 bg-amber-400/10 p-3">
                <div className="font-extrabold uppercase text-amber-300">Objective</div>
                <p className="mt-1 text-slate-100">{spec.objective}</p>
              </div>

              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                <div className="font-extrabold uppercase text-cyan-300">Key Rules</div>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-300">
                  {spec.keyRules.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </div>

              {spec.edgeCases.length > 0 && (
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <div className="font-extrabold uppercase text-emerald-300">
                    Special Edge Cases
                  </div>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-300">
                    {spec.edgeCases.map((e) => (
                      <li key={e}>{e}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <div className="font-extrabold uppercase text-amber-300">How to Win</div>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-300">
                    {spec.winConditions.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <div className="font-extrabold uppercase text-slate-400">Draws</div>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-300">
                    {spec.drawConditions.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setStepIdx(0);
                  setGuideOpen(true);
                  setShowRulesModal(false);
                }}
                className="w-full rounded-xl bg-amber-400 py-2.5 text-xs font-black text-slate-950 hover:bg-amber-300"
              >
                Replay Interactive Step-by-Step Guide
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
