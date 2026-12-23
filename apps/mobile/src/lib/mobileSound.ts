import { Platform, Vibration } from "react-native";
import { Audio, type AVPlaybackSource } from "expo-av";

export type MobileSoundType = "move" | "capture" | "check" | "wrong" | "solve" | "gameOver";
type Clip = "move" | "capture" | "check" | "end";

/** Rendered from the website's sound code, so both sound the same. */
const PACKS: Record<string, Record<Clip, AVPlaybackSource>> = {
  classic: {
    move: require("../../assets/sounds/classic_move.wav"),
    capture: require("../../assets/sounds/classic_capture.wav"),
    check: require("../../assets/sounds/classic_check.wav"),
    end: require("../../assets/sounds/classic_end.wav"),
  },
  cricket: {
    move: require("../../assets/sounds/cricket_move.wav"),
    capture: require("../../assets/sounds/cricket_capture.wav"),
    check: require("../../assets/sounds/cricket_check.wav"),
    end: require("../../assets/sounds/cricket_end.wav"),
  },
  space: {
    move: require("../../assets/sounds/space_move.wav"),
    capture: require("../../assets/sounds/space_capture.wav"),
    check: require("../../assets/sounds/space_check.wav"),
    end: require("../../assets/sounds/space_end.wav"),
  },
  tech: {
    move: require("../../assets/sounds/tech_move.wav"),
    capture: require("../../assets/sounds/tech_capture.wav"),
    check: require("../../assets/sounds/tech_check.wav"),
    end: require("../../assets/sounds/tech_end.wav"),
  },
};
export const SOUND_PACKS = [
  { id: "classic", label: "Classic Wood" },
  { id: "cricket", label: "Cricket Bat" },
  { id: "space", label: "Space Synth" },
  { id: "tech", label: "Tech Blip" },
  { id: "silent", label: "Silent" },
];

const CLIP_FOR: Record<MobileSoundType, Clip> = {
  move: "move",
  capture: "capture",
  check: "check",
  wrong: "capture",
  solve: "end",
  gameOver: "end",
};
const BUZZ: Record<MobileSoundType, number | number[]> = {
  move: 12,
  capture: 25,
  check: [0, 20, 40, 25],
  wrong: [0, 35, 35, 35],
  solve: [0, 18, 30, 30],
  gameOver: [0, 18, 30, 30],
};

let pack = "classic";
const loaded = new Map<string, Promise<Audio.Sound | null>>();

function load(clip: Clip): Promise<Audio.Sound | null> {
  const key = `${pack}:${clip}`;
  let sound = loaded.get(key);
  if (!sound) {
    sound = Audio.Sound.createAsync((PACKS[pack] ?? PACKS.classic!)[clip])
      .then((r) => r.sound)
      .catch(() => {
        loaded.delete(key);
        return null;
      });
    loaded.set(key, sound);
  }
  return sound;
}

/** Follows the player's sound choice, and loads the clips so the first move is not late. */
export function setMobileSoundPack(id: string): void {
  pack = id;
  if (id !== "silent") for (const clip of ["move", "capture", "check", "end"] as const) void load(clip);
}

export function triggerMobileFeedback(type: MobileSoundType): void {
  if (Platform.OS === "web") return;
  try {
    Vibration.vibrate(BUZZ[type]);
  } catch {
    // Some devices have no vibrator.
  }
  if (pack !== "silent") void load(CLIP_FOR[type]).then((s) => s?.replayAsync()).catch(() => undefined);
}
