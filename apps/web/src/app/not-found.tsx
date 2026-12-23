import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page not found — Chess7" };

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center gap-4 px-4 py-24 text-center">
      <div className="text-6xl">♟</div>
      <h1 className="text-2xl font-black text-white">Page not found</h1>
      <p className="text-sm text-slate-300">The link may be wrong, or the page may have moved.</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Link href="/play" className="rounded-xl bg-amber-400 px-4 py-2 text-sm font-black text-slate-950 hover:bg-amber-300">
          Play chess
        </Link>
        <Link href="/" className="rounded-xl border border-white/15 px-4 py-2 text-sm font-bold text-white hover:bg-white/10">
          Go to home page
        </Link>
      </div>
    </div>
  );
}
