"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

interface StatusData {
  mode: string;
  youtube?: {
    connected: boolean;
    oauthConfigured: boolean;
    id?: string;
    title?: string;
    customUrl?: string;
    thumbnail?: string;
    subscribers?: string;
    views?: string;
    videos?: string;
  };
  killSwitchFlag: boolean;
  guardrails: {
    strikes: number;
    qaFailStreak: number;
    apiErrorStreak: number;
    lastAvgRetentionPct: number | null;
  };
  quota: {
    date: string;
    uploadsToday: number;
    quotaUsedToday: number;
    repliesToday: number;
  };
  analytics: {
    avgRetentionPct?: number;
    avgCtrPct?: number;
    bestHoursUtc?: number[];
  } | null;
  queue: Array<{ videoId: string; title: string; matched: string[]; approved: boolean }>;
  recentAudits: Array<{
    videoId: string;
    events: Array<{ ts: string; stage: string; status: string }>;
  }>;
  ghRuns: Array<{
    id: number;
    status: string;
    conclusion: string | null;
    created_at: string;
    hasVideo?: boolean;
  }>;
}

const STARTER_IDEAS = [
  "Explain how the 1914 European borders triggered World War I in 30 seconds",
  "How one line of forgotten code cost Knight Capital $440 million in 45 minutes",
  "",
];

export default function StudioPage() {
  const router = useRouter();
  const [tab, setTab] = useState<"create" | "review" | "health">("create");
  const [data, setData] = useState<StatusData | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [prompt, setPrompt] = useState("");
  const [feedback, setFeedback] = useState("");
  const [model, setModel] = useState("gemini-2.5-flash");
  const [format, setFormat] = useState("both");
  const [voice, setVoice] = useState("en-US-AndrewMultilingualNeural");
  const [previewOnly, setPreviewOnly] = useState(true);
  const [activeRunId, setActiveRunId] = useState<number | null>(null);
  const [playerFormat, setPlayerFormat] = useState<"9x16" | "16x9">("9x16");
  const [publishTitle, setPublishTitle] = useState("");
  const [publishPrivacy, setPublishPrivacy] = useState<"private" | "unlisted" | "public">("private");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/status", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      const json = (await res.json()) as StatusData;
      setData(json);
    } catch {
      setErr("Could not refresh status");
    }
  }, [router]);

  useEffect(() => {
    let active = true;
    fetch("/api/status", { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401) {
          router.push("/login");
          return;
        }
        const json = (await res.json()) as StatusData;
        if (active) setData(json);
      })
      .catch(() => {
        if (active) setErr("Could not load studio status");
      });
    return () => {
      active = false;
    };
  }, [router]);

  async function runAction(payload: Record<string, unknown>, successText: string) {
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const res = await fetch("/api/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErr(json.error || "Something went wrong");
      } else {
        setMsg(successText);
        await load();
      }
    } catch {
      setErr("Network error — please try again");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  // Auto-poll every 5s while any run is in progress
  useEffect(() => {
    const hasInProgress = data?.ghRuns?.some((r) => r.status !== "completed");
    if (!hasInProgress) return;
    const timer = setInterval(() => {
      void load();
    }, 5000);
    return () => clearInterval(timer);
  }, [data?.ghRuns, load]);

  const friendlyRunStatus = (status: string, conclusion: string | null, hasVideo?: boolean) => {
    if (status !== "completed") return { label: "Creating video...", color: "text-amber-300 bg-amber-400/15" };
    if (conclusion === "success" && hasVideo) return { label: "Ready to Watch", color: "text-emerald-300 bg-emerald-400/15" };
    if (conclusion === "success") return { label: "Completed (No Video)", color: "text-slate-300 bg-white/10" };
    return { label: "Needs Attention", color: "text-rose-300 bg-rose-400/15" };
  };

  return (
    <main className="min-h-screen bg-[#07090D] text-slate-100 p-5 md:p-10">
      <div className="mx-auto max-w-4xl space-y-6">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
          <div>
            <h1 className="text-2xl font-bold text-white">Video Studio</h1>
            <p className="text-sm text-slate-400">Create, review, improve, and publish videos in one place.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {data?.youtube?.connected ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5">
                {data.youtube.thumbnail && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={data.youtube.thumbnail}
                    alt={data.youtube.title || "Channel"}
                    className="h-7 w-7 rounded-full"
                  />
                )}
                <div className="text-left">
                  <div className="text-xs font-bold text-white leading-tight">
                    {data.youtube.title}
                  </div>
                  <div className="text-[11px] text-emerald-300 leading-tight">
                    {data.youtube.customUrl || data.youtube.id} • {data.youtube.subscribers || "0"} subs
                  </div>
                </div>
              </div>
            ) : (
              <a
                href="/api/youtube/auth"
                className="rounded-lg border border-amber-400/50 bg-amber-400/10 px-3.5 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-400/20"
              >
                {data?.youtube?.oauthConfigured ? "Connect YouTube Account" : "YouTube Not Connected"}
              </a>
            )}
            <button
              onClick={() => void load()}
              className="rounded-lg border border-white/15 px-3.5 py-2 text-xs font-semibold hover:bg-white/10"
            >
              Refresh
            </button>
            <button
              onClick={() => void logout()}
              className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
            >
              Sign Out
            </button>
          </div>
        </header>

        {/* Simple 3-Tab Navigation */}
        <nav className="flex gap-2 rounded-xl border border-white/10 bg-[#0D1118] p-1.5">
          {[
            { id: "create", label: "1. Create Video" },
            { id: "review", label: "2. Review & Improve" },
            { id: "health", label: "3. Channel Health" },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-semibold transition ${
                tab === t.id
                  ? "bg-amber-400 text-slate-950"
                  : "text-slate-300 hover:bg-white/5"
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>

        {msg && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
            {msg}
          </div>
        )}
        {err && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
            {err}
          </div>
        )}

        {/* TAB 1: CREATE */}
        {tab === "create" && (
          <section className="rounded-2xl border border-white/10 bg-[#0D1118] p-6 space-y-5">
            <div>
              <h2 className="text-lg font-bold text-white">What video do you want to make?</h2>
              <p className="text-xs text-slate-400 mt-1">
                Describe your idea or paste your narration. Leave it blank to automatically pick a trending topic.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setPrompt(STARTER_IDEAS[0])}
                className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-slate-300 hover:border-amber-400"
              >
                Idea: 1914 WWI Map
              </button>
              <button
                type="button"
                onClick={() => setPrompt(STARTER_IDEAS[1])}
                className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-slate-300 hover:border-amber-400"
              >
                Idea: $440M Wall Street Glitch
              </button>
              <button
                type="button"
                onClick={() => setPrompt("")}
                className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-slate-300 hover:border-amber-400"
              >
                Auto-Pick Trending Topic
              </button>
            </div>

            <textarea
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Example: Make a 30-second suspense video on how one line of code crashed Wall Street..."
              className="w-full rounded-xl border border-white/10 bg-[#07090D] p-4 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
            />

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">AI Writer</label>
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#07090D] px-3 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                >
                  <option value="gemini-2.5-flash">Gemini Fast (Recommended)</option>
                  <option value="gemini-2.5-pro">Gemini Pro (Deep Script)</option>
                  <option value="gpt-4o-mini">GPT-4o Mini</option>
                  <option value="gpt-4o">GPT-4o</option>
                  <option value="deterministic-offline">Exact Prompt (No Rewrite)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Video Size</label>
                <select
                  value={format}
                  onChange={(e) => setFormat(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#07090D] px-3 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                >
                  <option value="both">Shorts + YouTube (Both)</option>
                  <option value="9x16">YouTube Shorts (Vertical)</option>
                  <option value="16x9">YouTube Video (Wide)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Voice</label>
                <select
                  value={voice}
                  onChange={(e) => setVoice(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#07090D] px-3 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                >
                  <option value="en-US-AndrewMultilingualNeural">Deep Narrator (Andrew)</option>
                  <option value="en-US-GuyNeural">Crisp US (Guy)</option>
                  <option value="en-GB-RyanNeural">British (Ryan)</option>
                  <option value="en-US-AvaNeural">Female (Ava)</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
              <label className="flex items-center gap-2.5 text-sm text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={previewOnly}
                  onChange={(e) => setPreviewOnly(e.target.checked)}
                  className="h-4 w-4 accent-amber-400"
                />
                Preview only (do not publish to YouTube yet)
              </label>

              <button
                disabled={busy}
                onClick={async () => {
                  await runAction(
                    {
                      action: "trigger_workflow",
                      mode: "produce",
                      dryRun: previewOnly,
                      prompt,
                      model,
                      format,
                      voice,
                    },
                    "Video creation started! Switch to '2. Review & Improve' to track progress."
                  );
                  setTab("review");
                }}
                className="rounded-xl bg-amber-400 px-7 py-3 text-sm font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
              >
                {busy ? "Starting..." : "Create Video"}
              </button>
            </div>
          </section>
        )}

        {/* TAB 2: REVIEW & IMPROVE */}
        {tab === "review" && (
          <section className="space-y-5">
            {/* Recent Runs */}
            <div className="rounded-2xl border border-white/10 bg-[#0D1118] p-6">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-white">Your Video Runs</h2>
                <button
                  onClick={() => void load()}
                  className="text-xs text-amber-400 hover:underline"
                >
                  Check for updates
                </button>
              </div>

              {(!data?.ghRuns || data.ghRuns.length === 0) && (
                <p className="mt-3 text-sm text-slate-400">
                  No video runs yet. Go to &ldquo;1. Create Video&rdquo; to start your first one.
                </p>
              )}

              <div className="mt-4 space-y-3">
                {data?.ghRuns.map((r) => {
                  const st = friendlyRunStatus(r.status, r.conclusion, r.hasVideo);
                  return (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#07090D] p-4"
                    >
                      <div>
                        <div className="text-sm font-semibold text-white">
                          Video Batch #{r.id}
                        </div>
                        <div className="text-xs text-slate-400">
                          {new Date(r.created_at).toLocaleString()}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${st.color}`}>
                          {st.label}
                        </span>
                        {r.status === "completed" && r.conclusion === "success" && r.hasVideo && (
                          <>
                            <button
                              onClick={() => setActiveRunId(r.id)}
                              className="rounded-lg bg-amber-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300"
                            >
                              Watch Video
                            </button>
                            <a
                              href={`/api/video?runId=${r.id}&format=9x16&download=1`}
                              className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
                            >
                              9:16 MP4
                            </a>
                            <a
                              href={`/api/video?runId=${r.id}&format=16x9&download=1`}
                              className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
                            >
                              16:9 MP4
                            </a>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* In-App Web Video Player */}
            {activeRunId && (
              <div className="rounded-2xl border border-amber-400/40 bg-[#0D1118] p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-white">
                      Video Preview — Batch #{activeRunId}
                    </h3>
                    <p className="text-xs text-slate-400">
                      Watch directly in your browser or download either format.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setPlayerFormat("9x16")}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        playerFormat === "9x16"
                          ? "bg-amber-400 text-slate-950"
                          : "bg-white/10 text-slate-300"
                      }`}
                    >
                      9:16 Short
                    </button>
                    <button
                      onClick={() => setPlayerFormat("16x9")}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        playerFormat === "16x9"
                          ? "bg-amber-400 text-slate-950"
                          : "bg-white/10 text-slate-300"
                      }`}
                    >
                      16:9 Wide
                    </button>
                    <button
                      onClick={() => setActiveRunId(null)}
                      className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/10"
                    >
                      Close
                    </button>
                  </div>
                </div>

                <div className="flex justify-center rounded-xl bg-black p-3">
                  <video
                    key={`${activeRunId}-${playerFormat}`}
                    controls
                    playsInline
                    className={
                      playerFormat === "9x16"
                        ? "max-h-[540px] rounded-lg"
                        : "w-full max-h-[540px] rounded-lg"
                    }
                    src={`/api/video?runId=${activeRunId}&format=${playerFormat}`}
                  />
                </div>

                {/* Direct Publish to Connected YouTube Channel */}
                <div className="rounded-xl border border-white/10 bg-[#07090D] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-bold text-white">
                      Publish Directly to YouTube{" "}
                      {data?.youtube?.connected ? (
                        <span className="text-emerald-400">({data.youtube.title})</span>
                      ) : (
                        <span className="text-amber-400">(Connect YouTube first)</span>
                      )}
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <input
                      type="text"
                      value={publishTitle}
                      onChange={(e) => setPublishTitle(e.target.value)}
                      placeholder={`Video Title (default: Batch #${activeRunId})`}
                      className="sm:col-span-2 rounded-lg border border-white/10 bg-[#0D1118] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                    />
                    <select
                      value={publishPrivacy}
                      onChange={(e) => setPublishPrivacy(e.target.value as typeof publishPrivacy)}
                      className="rounded-lg border border-white/10 bg-[#0D1118] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                    >
                      <option value="private">Private (Safe)</option>
                      <option value="unlisted">Unlisted</option>
                      <option value="public">Public</option>
                    </select>
                  </div>
                  <button
                    disabled={busy || !data?.youtube?.connected}
                    onClick={async () => {
                      setBusy(true);
                      setMsg(null);
                      setErr(null);
                      try {
                        const res = await fetch("/api/youtube/publish", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            runId: activeRunId,
                            format: playerFormat,
                            title: publishTitle || undefined,
                            privacyStatus: publishPrivacy,
                          }),
                        });
                        const json = (await res.json()) as { url?: string; error?: string };
                        if (!res.ok) setErr(json.error || "Upload failed");
                        else setMsg(`Published to YouTube! ${json.url || ""}`);
                      } catch {
                        setErr("Upload request failed");
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="rounded-lg bg-emerald-400 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-300 disabled:opacity-40"
                  >
                    {busy ? "Uploading..." : `Publish ${playerFormat} to YouTube`}
                  </button>
                </div>
              </div>
            )}

            {/* Give Feedback & Re-Create */}
            <div className="rounded-2xl border border-white/10 bg-[#0D1118] p-6 space-y-4">
              <div>
                <h2 className="text-lg font-bold text-white">Want to improve the video?</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Tell us what to change (pacing, hook, facts, tone) and click below to generate an improved version.
                </p>
              </div>
              <textarea
                rows={3}
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="Example: Make the opening hook punchier, add more suspense, and mention the exact year 1913."
                className="w-full rounded-xl border border-white/10 bg-[#07090D] p-3.5 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
              <button
                disabled={busy || !feedback.trim()}
                onClick={() =>
                  void runAction(
                    {
                      action: "trigger_workflow",
                      mode: "produce",
                      dryRun: previewOnly,
                      prompt,
                      feedback,
                      model,
                      format,
                      voice,
                    },
                    "Improved version started! Check 'Your Video Runs' above in ~2 minutes."
                  )
                }
                className="rounded-xl bg-amber-400 px-6 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-40"
              >
                Apply Feedback &amp; Re-Create
              </button>
            </div>

            {/* Sensitive Topic Approvals */}
            {data?.queue && data.queue.length > 0 && (
              <div className="rounded-2xl border border-white/10 bg-[#0D1118] p-6 space-y-3">
                <h2 className="text-lg font-bold text-white">Waiting for Your Approval</h2>
                {data.queue.map((item) => (
                  <div
                    key={item.videoId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#07090D] p-4"
                  >
                    <div>
                      <div className="text-sm font-semibold text-white">{item.title}</div>
                      <div className="text-xs text-amber-400">Sensitive topic check</div>
                    </div>
                    <div className="flex gap-2">
                      {item.approved ? (
                        <span className="rounded-md bg-emerald-500/20 px-3 py-1 text-xs text-emerald-300">
                          Approved
                        </span>
                      ) : (
                        <>
                          <button
                            disabled={busy}
                            onClick={() =>
                              void runAction({ action: "approve_video", videoId: item.videoId }, "Approved for publishing")
                            }
                            className="rounded-lg bg-emerald-400 px-3.5 py-1.5 text-xs font-bold text-slate-950"
                          >
                            Approve &amp; Publish
                          </button>
                          <button
                            disabled={busy}
                            onClick={() =>
                              void runAction({ action: "reject_video", videoId: item.videoId }, "Removed from queue")
                            }
                            className="rounded-lg bg-rose-500/20 px-3.5 py-1.5 text-xs font-semibold text-rose-300"
                          >
                            Reject
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* TAB 3: CHANNEL HEALTH */}
        {tab === "health" && (
          <section className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-white/10 bg-[#0D1118] p-5">
                <div className="text-xs text-slate-400">Automation Safety</div>
                <div
                  className={`mt-2 text-lg font-bold ${
                    data?.killSwitchFlag ? "text-rose-400" : "text-emerald-400"
                  }`}
                >
                  {data?.killSwitchFlag ? "Paused" : "Healthy & Active"}
                </div>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#0D1118] p-5">
                <div className="text-xs text-slate-400">Today&apos;s Uploads</div>
                <div className="mt-2 text-lg font-bold text-white">
                  {data?.quota.uploadsToday ?? 0} of 2
                </div>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#0D1118] p-5">
                <div className="text-xs text-slate-400">Average Viewer Retention</div>
                <div className="mt-2 text-lg font-bold text-white">
                  {data?.analytics?.avgRetentionPct ?? "—"}%
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#0D1118] p-6 space-y-4">
              <div>
                <h2 className="text-lg font-bold text-white">Autonomous Channel Agents</h2>
                <p className="text-xs text-slate-400">
                  Specialized agents running on schedule to grow, protect, and optimize your YouTube channel.
                </p>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {[
                  {
                    name: "1. Scout & Trend Agent",
                    schedule: "Daily 11:00 UTC",
                    role: "Scans HN, Reddit, RSS, GitHub, Google Trends & YouTube Most Popular; enforces 14-day deduplication.",
                    mode: "produce",
                  },
                  {
                    name: "2. Script & Fact-Check Agent",
                    schedule: "On every video",
                    role: "Writes sourced scripts across Gemini / GPT models and drops any claim without a verified source ID.",
                    mode: "produce",
                  },
                  {
                    name: "3. Director & QA Agent",
                    schedule: "On every video",
                    role: "Generates voiceover, validates image year/license/privacy, renders 9:16 + 16:9 at -14 LUFS, checks silence/black frames.",
                    mode: "produce",
                  },
                  {
                    name: "4. Community & Moderation Agent",
                    schedule: "Every hour (:15)",
                    role: "Holds spam/links/slurs for review, skips hostile/political threads, and auto-replies to low-risk comments.",
                    mode: "moderate",
                  },
                  {
                    name: "5. Growth & Analytics Agent",
                    schedule: "Daily 11:00 UTC",
                    role: "Reads YouTube retention, CTR & swipe-away stats, ranks winning hooks/lengths, and trips the Kill Switch if retention drops.",
                    mode: "analytics",
                  },
                  {
                    name: "6. Full Autopilot (All Agents)",
                    schedule: "Daily 11:00 UTC",
                    role: "Runs Analytics → Scout → Script → Render → QA → Publish → Moderation end-to-end.",
                    mode: "full",
                  },
                ].map((ag) => (
                  <div
                    key={ag.name}
                    className="rounded-xl border border-white/10 bg-[#07090D] p-4 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-white">{ag.name}</span>
                        <span className="text-[11px] font-mono text-amber-400">{ag.schedule}</span>
                      </div>
                      <p className="mt-1.5 text-xs text-slate-400">{ag.role}</p>
                    </div>
                    <button
                      disabled={busy}
                      onClick={() =>
                        void runAction(
                          { action: "trigger_workflow", mode: ag.mode, dryRun: previewOnly },
                          `${ag.name} started`
                        )
                      }
                      className="self-start rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold hover:bg-white/10 disabled:opacity-40"
                    >
                      Run Agent Now
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
