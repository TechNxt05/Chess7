"use client";

import { useEffect } from "react";
import Link from "next/link";
import { reloadIfOutdated, reportError } from "@/lib/reportError";

export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    if (!reloadIfOutdated(error)) reportError(error);
  }, [error]);

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center gap-4 px-4 py-24 text-center">
      <div className="text-6xl">♚</div>
      <h1 className="text-2xl font-black text-white">This page ran into a problem</h1>
      <p className="text-sm text-slate-300">
        Try again. A live game is safe: it is kept on the server and you can come back to it.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={reset}
          className="rounded-xl bg-amber-400 px-4 py-2 text-sm font-black text-slate-950 hover:bg-amber-300"
        >
          Try again
        </button>
        <Link href="/" className="rounded-xl border border-white/15 px-4 py-2 text-sm font-bold text-white hover:bg-white/10">
          Go to home page
        </Link>
      </div>
    </div>
  );
}
