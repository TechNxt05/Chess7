import React, { useEffect, useRef, useState } from "react";
import { Text, type StyleProp, type TextStyle } from "react-native";
import { formatClock } from "../lib/clock";

/**
 * Counts down smoothly from the last value the server sent. `sync` must change identity on every
 * server update; the time since that update is measured locally, so clock skew does not matter.
 *
 * It keeps its own state so that a tick redraws this one text and never the board around it.
 */
export function Countdown({
  sync,
  ms,
  running,
  format = formatClock,
  style,
}: {
  sync: object | null;
  ms: number;
  running: boolean;
  /** Must be a stable function. */
  format?: (ms: number) => string;
  style?: StyleProp<TextStyle>;
}) {
  const [text, setText] = useState(() => format(ms));
  const base = useRef({ sync: null as object | null, ms: -1, at: 0 });

  useEffect(() => {
    // Starting or pausing without news from the server must not restart the count.
    if (base.current.sync !== sync || base.current.ms !== ms) {
      base.current = { sync, ms, at: performance.now() };
    }
    if (!running) {
      setText(format(ms));
      return;
    }
    // The same text again costs nothing: React skips the redraw.
    const tick = () => setText(format(Math.max(0, base.current.ms - (performance.now() - base.current.at))));
    tick();
    const timer = setInterval(tick, 100);
    return () => clearInterval(timer);
  }, [sync, ms, running, format]);

  return <Text style={style}>{text}</Text>;
}
