import { useCallback, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useMobileAuth } from "../context/AuthContext";

/**
 * Guest identity. The id is a private key: whoever knows it can take this guest's seat, so it is
 * sent only to our own server and never shown to other players.
 */
const ID_KEY = "chess7_guest_id";
const NAME_KEY = "chess7_guest_name";
let idPromise: Promise<string> | null = null;

export function getGuestId(): Promise<string> {
  idPromise ??= (async () => {
    const part = () => Math.random().toString(36).slice(2, 12);
    const fresh = `g-${part()}${part()}${part()}`;
    try {
      const saved = await AsyncStorage.getItem(ID_KEY);
      if (saved) return saved;
      await AsyncStorage.setItem(ID_KEY, fresh);
    } catch {
      // Storage unavailable: keep one id for as long as the app is open.
    }
    return fresh;
  })();
  return idPromise;
}

/** Who we are in online games: the account when signed in, otherwise this device's guest. */
export function useMobileIdentity() {
  const { user, loading } = useMobileAuth();
  const [guest, setGuest] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([getGuestId(), AsyncStorage.getItem(NAME_KEY).catch(() => null)]).then(([id, name]) => {
      if (active) setGuest({ id, name: name ?? "" });
    });
    return () => {
      active = false;
    };
  }, []);

  const saveName = useCallback((name: string) => {
    const clean = name.trim().slice(0, 24) || "Player 7";
    setGuest((g) => (g ? { ...g, name: clean } : g));
    void AsyncStorage.setItem(NAME_KEY, clean).catch(() => undefined);
  }, []);

  return {
    /** False until we know whether this is an account or a guest: wait before joining anything. */
    ready: !loading && guest !== null,
    playerId: user?.id ?? guest?.id ?? "",
    /** Only sent for guests: signed-in players are recognised by their token. */
    guestId: user ? undefined : guest?.id,
    playerName: user?.username || guest?.name || "Player 7",
    saveName,
  };
}
