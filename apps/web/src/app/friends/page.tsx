"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { TIME_CONTROL_PRESETS, VARIANT_META, type ChessVariant } from "@chess7/chess-engine";
import { QRCodeSVG } from "qrcode.react";
import {
  Brain,
  Check,
  Copy,
  Eye,
  Link2,
  QrCode,
  Share2,
  Swords,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { usePresence, type FriendItem } from "@/components/PresenceAndInvitesProvider";
import { apiFetch } from "@/lib/api";

interface PendingItem {
  friendshipId: string;
  id: string;
  username: string;
  friendCode: string;
  createdAt: string;
}

export default function FriendsPage() {
  const { user, loading, setPendingFriendCount } = useAuth();
  const { friends, refreshFriends, sendMatchInvite } = usePresence();

  const [incoming, setIncoming] = useState<PendingItem[]>([]);
  const [outgoing, setOutgoing] = useState<PendingItem[]>([]);
  const [targetInput, setTargetInput] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [friendLink, setFriendLink] = useState<string | null>(null);
  const [showQrModal, setShowQrModal] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Challenge Modal state
  const [challengeTarget, setChallengeTarget] = useState<FriendItem | null>(null);
  const [variant, setVariant] = useState<ChessVariant>("standard");
  const [presetId, setPresetId] = useState("5+3");
  const [colorPref, setColorPref] = useState<"random" | "w" | "b">("random");
  const [liveAnalysis, setLiveAnalysis] = useState(false);

  const loadAll = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{
        friends: FriendItem[];
        incoming: PendingItem[];
        outgoing: PendingItem[];
      }>("/api/friends");
      setIncoming(res.incoming ?? []);
      setOutgoing(res.outgoing ?? []);
      setPendingFriendCount(res.incoming?.length ?? 0);
      await refreshFriends();
    } catch {
      // ignore
    }
  }, [user, refreshFriends, setPendingFriendCount]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const copyText = (key: string, value: string) => {
    void navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleSendRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      const res = await apiFetch<{ message: string }>("/api/friends/request", {
        method: "POST",
        body: JSON.stringify({ target: targetInput }),
      });
      setFeedback(res.message);
      setTargetInput("");
      void loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send request");
    }
  };

  const attempt = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    }
  };

  const handleRespond = (id: string, action: "accept" | "decline") =>
    attempt(async () => {
      await apiFetch(`/api/friends/${id}/respond`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      await loadAll();
    });

  const handleRemove = (id: string) =>
    attempt(async () => {
      await apiFetch(`/api/friends/${id}`, { method: "DELETE" });
      await loadAll();
    });

  const handleGenerateFriendLink = () =>
    attempt(async () => {
      const res = await apiFetch<{ code: string; path: string }>("/api/friends/link", { method: "POST" });
      setFriendLink(`${window.location.origin}${res.path}`);
    });

  const handleShareLink = async (url: string) => {
    if (navigator.share) {
      await navigator.share({
        title: "Add me on Chess7",
        text: `Accept my Chess7 friend invite!`,
        url,
      }).catch(() => {});
    } else {
      copyText("link", url);
    }
  };

  const handleSendChallenge = () => {
    if (!challengeTarget) return;
    const preset = TIME_CONTROL_PRESETS.find((p) => p.id === presetId) ?? TIME_CONTROL_PRESETS[4];
    sendMatchInvite({
      toUserId: challengeTarget.id,
      variant,
      baseSeconds: preset.baseSeconds,
      incrementSeconds: preset.incrementSeconds,
      colorPref,
      liveAnalysisEnabled: liveAnalysis,
    });
    setChallengeTarget(null);
  };

  if (loading) {
    return <div className="p-10 text-center text-sm text-slate-400">Loading Friends...</div>;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-lg px-4 py-12 text-center">
        <div className="rounded-3xl border border-white/10 bg-white/5 p-8">
          <Users className="mx-auto h-10 w-10 text-amber-400" />
          <h1 className="mt-3 text-xl font-black text-white">Friends &amp; Online Challenges</h1>
          <p className="mt-2 text-sm text-slate-400">
            Sign in or register to add friends by User ID or link, see who is online, and challenge them directly.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link
              href="/login?next=/friends"
              className="rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-xs font-bold text-white hover:bg-white/10"
            >
              Login
            </Link>
            <Link
              href="/register?next=/friends"
              className="rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-black text-slate-950 hover:bg-amber-300"
            >
              Register
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const onlineFriends = friends.filter((f) => f.status !== "OFFLINE");

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      {/* Header & My Identity Card */}
      <div className="grid gap-5 lg:grid-cols-[1.2fr,1fr]">
        <div className="rounded-3xl border border-white/10 bg-gradient-to-br from-slate-900 to-slate-950 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-amber-400">Your Profile</p>
              <h1 className="mt-1 text-2xl font-black text-white">{user.username}</h1>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                <button
                  onClick={() => copyText("code", user.friendCode)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-1.5 font-black text-amber-300"
                >
                  <span>Code: {user.friendCode}</span>
                  {copiedKey === "code" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
                <button
                  onClick={() => copyText("uuid", user.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 font-mono text-[11px] text-slate-300"
                >
                  <span>ID: {user.id.slice(0, 8)}…</span>
                  {copiedKey === "uuid" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                onClick={handleGenerateFriendLink}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-black text-slate-950 hover:bg-amber-300"
              >
                <Link2 className="h-3.5 w-3.5" /> Friend Invite Link
              </button>
            </div>
          </div>

          {friendLink && (
            <div className="mt-4 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-3">
              <p className="text-[11px] font-bold text-emerald-300">
                Anyone clicking this link becomes your friend automatically:
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  readOnly
                  value={friendLink}
                  className="min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-950/70 px-3 py-2 text-xs text-slate-200"
                />
                <button
                  onClick={() => copyText("link", friendLink)}
                  className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20"
                >
                  {copiedKey === "link" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  Copy
                </button>
                <button
                  onClick={() => handleShareLink(friendLink)}
                  className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20"
                >
                  <Share2 className="h-3.5 w-3.5" /> Share
                </button>
                <button
                  onClick={() => setShowQrModal(true)}
                  className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-3 py-2 text-xs font-black text-slate-950"
                >
                  <QrCode className="h-3.5 w-3.5" /> QR
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Add Friend by User ID / Friend Code / Username */}
        <div className="rounded-3xl border border-white/10 bg-white/5 p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-sm font-black text-white">
            <UserPlus className="h-4 w-4 text-amber-400" /> Add Friend by ID or Username
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Enter a Friend Code (<span className="text-amber-300">CH7-XXXX</span>), full User ID, or Username.
          </p>
          <form onSubmit={handleSendRequest} className="mt-3 flex gap-2">
            <input
              type="text"
              value={targetInput}
              onChange={(e) => setTargetInput(e.target.value)}
              placeholder="CH7-4A9F or username or UUID"
              className="min-w-0 flex-1 rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2.5 text-sm text-white outline-none focus:border-amber-400"
            />
            <button
              type="submit"
              className="shrink-0 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-black text-slate-950 hover:bg-amber-300"
            >
              Send
            </button>
          </form>
          {feedback && <p className="mt-2 text-xs font-bold text-emerald-300">{feedback}</p>}
          {error && <p className="mt-2 text-xs font-bold text-rose-300">{error}</p>}
        </div>
      </div>

      {/* Online Friends & All Friends */}
      <div className="grid gap-6 lg:grid-cols-[1.5fr,1fr]">
        <div className="rounded-3xl border border-white/10 bg-white/5 p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-black text-white">
              Friends ({friends.length}) ·{" "}
              <span className="text-emerald-400">{onlineFriends.length} Online</span>
            </h2>
          </div>

          {friends.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-xs text-slate-400">
              No friends yet. Share your Friend Invite Link or add a friend by their CH7 code!
            </p>
          ) : (
            <div className="space-y-2.5">
              {friends.map((f) => (
                <div
                  key={f.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        f.status === "ONLINE"
                          ? "bg-emerald-400"
                          : f.status === "IN_GAME"
                            ? "bg-amber-400"
                            : "bg-slate-600"
                      }`}
                    />
                    <div>
                      <p className="text-sm font-bold text-white">{f.username}</p>
                      <p className="text-[11px] text-slate-400">
                        {f.friendCode} ·{" "}
                        {f.status === "ONLINE"
                          ? "Online"
                          : f.status === "IN_GAME"
                            ? "In a Game"
                            : "Offline"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Link
                      href={`/profile/${f.id}`}
                      className="rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-white/10"
                    >
                      Profile
                    </Link>
                    {f.status === "IN_GAME" && f.gameId && (
                      <Link
                        href={`/game/${f.gameId}?spectate=1`}
                        className="inline-flex items-center gap-1 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-400/20"
                      >
                        <Eye className="h-3.5 w-3.5" /> Watch
                      </Link>
                    )}
                    <button
                      onClick={() => setChallengeTarget(f)}
                      className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-amber-300"
                    >
                      <Swords className="h-3.5 w-3.5" /> Challenge
                    </button>
                    <button
                      onClick={() => handleRemove(f.friendshipId)}
                      title="Remove friend"
                      className="rounded-xl border border-white/10 p-1.5 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Pending Requests */}
        <div className="space-y-4">
          <div className="rounded-3xl border border-white/10 bg-white/5 p-5">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-black text-white">
              <UserCheck className="h-4 w-4 text-emerald-400" /> Incoming Requests ({incoming.length})
            </h2>
            {incoming.length === 0 ? (
              <p className="text-xs text-slate-400">No pending incoming requests.</p>
            ) : (
              <div className="space-y-2">
                {incoming.map((req) => (
                  <div
                    key={req.friendshipId}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2.5"
                  >
                    <div>
                      <p className="text-xs font-bold text-white">{req.username}</p>
                      <p className="text-[10px] text-slate-400">{req.friendCode}</p>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        onClick={() => handleRespond(req.friendshipId, "accept")}
                        className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-black text-slate-950"
                      >
                        Accept
                      </button>
                      <button
                        onClick={() => handleRespond(req.friendshipId, "decline")}
                        className="rounded-lg border border-white/10 px-2.5 py-1 text-[11px] font-bold text-slate-300"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-3xl border border-white/10 bg-white/5 p-5">
            <h2 className="mb-3 text-sm font-black text-white">
              Sent Requests ({outgoing.length})
            </h2>
            {outgoing.length === 0 ? (
              <p className="text-xs text-slate-400">No outgoing requests.</p>
            ) : (
              <div className="space-y-2">
                {outgoing.map((req) => (
                  <div
                    key={req.friendshipId}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2.5"
                  >
                    <div>
                      <p className="text-xs font-bold text-white">{req.username}</p>
                      <p className="text-[10px] text-slate-400">{req.friendCode} · Pending</p>
                    </div>
                    <button
                      onClick={() => handleRemove(req.friendshipId)}
                      className="rounded-lg border border-white/10 px-2.5 py-1 text-[11px] font-bold text-slate-300 hover:text-rose-300"
                    >
                      Cancel
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Friend Link QR Modal */}
      {showQrModal && friendLink && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center">
          <div className="w-full max-w-sm rounded-3xl border border-white/15 bg-slate-950 p-6 text-center shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-black text-white">Scan to Add Friend</h3>
              <button onClick={() => setShowQrModal(false)} className="text-slate-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mx-auto inline-block rounded-2xl bg-white p-4">
              <QRCodeSVG value={friendLink} size={200} />
            </div>
            <p className="mt-3 text-xs text-slate-400">
              Your friend scans this QR code on mobile to connect with <strong className="text-white">{user.username}</strong>.
            </p>
          </div>
        </div>
      )}

      {/* Challenge Friend Modal */}
      {challengeTarget && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center">
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-slate-950 p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-black text-white">
                Challenge {challengeTarget.username}
              </h3>
              <button onClick={() => setChallengeTarget(null)} className="text-slate-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-300">Variant</label>
                <select
                  value={variant}
                  onChange={(e) => setVariant(e.target.value as ChessVariant)}
                  className="w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-sm text-white"
                >
                  {Object.entries(VARIANT_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-300">Time Control</label>
                <select
                  value={presetId}
                  onChange={(e) => setPresetId(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-sm text-white"
                >
                  {TIME_CONTROL_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-300">Your Color</label>
                <div className="grid grid-cols-3 gap-2">
                  {(["random", "w", "b"] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColorPref(c)}
                      className={`rounded-xl py-2 text-xs font-bold ${
                        colorPref === c
                          ? "bg-amber-400 text-slate-950"
                          : "border border-white/10 bg-white/5 text-slate-300"
                      }`}
                    >
                      {c === "random" ? "Random" : c === "w" ? "White" : "Black"}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-white/10 bg-white/5 p-3">
                <div>
                  <p className="flex items-center gap-1.5 text-xs font-black text-white">
                    <Brain className="h-3.5 w-3.5 text-emerald-400" /> Live In-Game Analysis
                  </p>
                  <p className="text-[11px] text-slate-400">
                    When ON, advantage bar, best move &amp; accuracy show to BOTH players live.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={liveAnalysis}
                  onChange={(e) => setLiveAnalysis(e.target.checked)}
                  className="h-5 w-5 accent-amber-400"
                />
              </label>

              <button
                onClick={handleSendChallenge}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 py-3 text-sm font-black text-slate-950 hover:bg-amber-300"
              >
                <Swords className="h-4 w-4" /> Send Challenge
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
