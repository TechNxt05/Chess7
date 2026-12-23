/**
 * Guest identity. The id is a private key: whoever knows it can take this guest's seat, so it is
 * random, sent only to our own server, and never shown to other players.
 */
let memoryId: string | null = null;

export function getGuestId(): string {
  if (typeof window === "undefined") return "";
  try {
    let id = localStorage.getItem("chess7_guest_id");
    if (!id) {
      id = `g-${newId()}`;
      localStorage.setItem("chess7_guest_id", id);
    }
    return id;
  } catch {
    // Storage is blocked (private mode): keep one id for as long as the page is open.
    return (memoryId ??= `g-${newId()}`);
  }
}

function newId(): string {
  // randomUUID only exists on secure origins; getRandomValues works everywhere.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function getGuestName(): string {
  try {
    return (
      sessionStorage.getItem("chess7_guest_name")?.trim() ||
      localStorage.getItem("chess7_guest_name")?.trim() ||
      ""
    );
  } catch {
    return "";
  }
}

export function setGuestName(name: string): void {
  try {
    sessionStorage.setItem("chess7_guest_name", name);
    localStorage.setItem("chess7_guest_name", name);
  } catch {
    // Not being able to remember the name is fine.
  }
}
