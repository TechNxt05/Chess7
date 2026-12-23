"use client";

import { useEffect } from "react";
import { reloadIfOutdated, reportError } from "@/lib/reportError";

/** Used only when the page frame itself fails, so it cannot rely on the site's styles or menus. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    if (!reloadIfOutdated(error)) reportError(error);
  }, [error]);

  return (
    <html lang="en">
      <body style={{ margin: 0, background: "#090d16", color: "#f8fafc", fontFamily: "system-ui, sans-serif" }}>
        <main style={{ maxWidth: 480, margin: "0 auto", padding: "120px 16px", textAlign: "center" }}>
          <h1>Chess7 could not load</h1>
          <p>Please load the page again. Your games are safe on the server.</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{ background: "#fbbf24", color: "#0f172a", border: 0, borderRadius: 12, padding: "10px 18px", fontWeight: 800, cursor: "pointer" }}
          >
            Reload
          </button>
        </main>
      </body>
    </html>
  );
}
