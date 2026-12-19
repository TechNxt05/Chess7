import { Platform, Vibration } from "react-native";

export type MobileSoundType = "move" | "capture" | "check" | "wrong" | "solve" | "gameOver";

export function triggerMobileFeedback(type: MobileSoundType, enabled = true): void {
  if (!enabled || Platform.OS === "web") return;
  try {
    switch (type) {
      case "move":
        Vibration.vibrate(12);
        break;
      case "capture":
        Vibration.vibrate(25);
        break;
      case "check":
        Vibration.vibrate([0, 20, 40, 25]);
        break;
      case "wrong":
        Vibration.vibrate([0, 35, 35, 35]);
        break;
      case "solve":
      case "gameOver":
        Vibration.vibrate([0, 18, 30, 30]);
        break;
    }
  } catch {
    // Ignore on devices without vibrator permission
  }
}
