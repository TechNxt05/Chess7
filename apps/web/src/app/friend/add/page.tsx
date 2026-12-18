"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, UserPlus } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { usePresence } from "@/components/PresenceAndInvitesProvider";
import { apiFetch } from "@/lib/api";

function FriendAddContent() {
  const router = useRouter();
  const search = useSearchParams();
  const code = search.get("code") || "";
  const { user, loading } = useAuth();
  const { refreshFriends } = usePresence();

  const [creator, setCreator] = useState<{ id: string; username: string; friendCode: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!code) {
      setError("Missing friend invite code.");
      return;
    }
    void apiFetch<{ creator: { id: string; username: string; friendCode: string } }>(
      `/api/friends/link/${encodeURIComponent(code)}`
    )
      .then((res) => setCreator(res.creator))
      .catch((err) => setError(err instanceof Error ? err.message : "Invalid or expired link"));
  }, [code]);

  const handleAccept = async () => {
    if (!code) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch(`/api/friends/link/${encodeURIComponent(code)}/accept`, {
        method: "POST",
      });
      setAccepted(true);
      await refreshFriends();
      setTimeout(() => router.push("/friends"), 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not accept friend invite");
    } finally {
      setSubmitting(false);
    }
  };

  const nextUrl = `/friend/add?code=${encodeURIComponent(code)}`;

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md items-center px-4 py-8">
      <div className="w-full rounded-3xl border border-white/10 bg-white/5 p-6 text-center shadow-2xl sm:p-8">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-300">
          <UserPlus className="h-6 w-6" />
        </span>
        <h1 className="mt-4 text-xl font-black text-white">Chess7 Friend Invite</h1>

        {error && (
          <p className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-bold text-rose-300">
            {error}
          </p>
        )}

        {creator && !error && (
          <div className="mt-4 space-y-4">
            <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-4">
              <p className="text-base font-black text-white">{creator.username}</p>
              <p className="text-xs text-amber-300">{creator.friendCode}</p>
              <p className="mt-1 text-xs text-slate-400">wants to add you as a friend on Chess7</p>
            </div>

            {accepted ? (
              <div className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/20 px-4 py-3 text-xs font-black text-emerald-300">
                <Check className="h-4 w-4" /> Friendship Accepted! Redirecting...
              </div>
            ) : !loading && !user ? (
              <div className="space-y-2">
                <p className="text-xs text-slate-400">Sign in or register to accept this friend invite:</p>
                <div className="grid grid-cols-2 gap-2">
                  <Link
                    href={`/login?next=${encodeURIComponent(nextUrl)}`}
                    className="rounded-xl border border-white/15 bg-white/5 py-2.5 text-xs font-bold text-white"
                  >
                    Login
                  </Link>
                  <Link
                    href={`/register?next=${encodeURIComponent(nextUrl)}`}
                    className="rounded-xl bg-amber-400 py-2.5 text-xs font-black text-slate-950"
                  >
                    Register
                  </Link>
                </div>
              </div>
            ) : (
              <button
                onClick={handleAccept}
                disabled={submitting || loading}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 py-3 text-sm font-black text-slate-950 hover:bg-amber-300 disabled:opacity-60"
              >
                <Check className="h-4 w-4" />
                {submitting ? "Accepting..." : "Accept Friendship"}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function FriendAddPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-slate-400">Loading invite...</div>}>
      <FriendAddContent />
    </Suspense>
  );
}
