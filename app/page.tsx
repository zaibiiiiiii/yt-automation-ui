"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

interface StatusData {
  mode: string;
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
    shortsSwipeStayPct?: number;
    bestHoursUtc?: number[];
    rankedHooks?: string[];
    rankedFormats?: string[];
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
    html_url: string;
  }>;
}

export default function DashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<StatusData | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [dryRun, setDryRun] = useState(true);
  const [prompt, setPrompt] = useState("");
  const [model, setModel] = useState("gemini-2.5-flash");
  const [format, setFormat] = useState("both");
  const [voice, setVoice] = useState("en-US-AndrewMultilingualNeural");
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
      setErr("Failed to load dashboard status");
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
        if (active) setErr("Failed to load dashboard status");
      });
    return () => {
      active = false;
    };
  }, [router]);

  async function runAction(payload: Record<string, unknown>, label: string) {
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
        setErr(json.error || `${label} failed`);
      } else {
        setMsg(`${label} succeeded`);
        await load();
      }
    } catch {
      setErr(`${label} failed`);
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  return (
    <main className="min-h-screen bg-[#07090D] text-slate-100 p-6 md:p-10">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
          <div>
            <div className="text-xs font-mono uppercase tracking-widest text-amber-400">
              YouTube Automation Control
            </div>
            <h1 className="text-2xl font-bold text-white">Studio Pipeline Dashboard</h1>
          </div>
          <div className="flex items-center gap-3">
            <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-mono text-slate-300">
              mode: {data?.mode || "..."}
            </span>
            <button
              onClick={() => void load()}
              className="rounded-lg border border-white/15 px-3.5 py-1.5 text-xs font-semibold hover:bg-white/10"
            >
              Refresh
            </button>
            <button
              onClick={() => void logout()}
              className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
            >
              Sign Out
            </button>
          </div>
        </header>

        {msg && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-300">
            {msg}
          </div>
        )}
        {err && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
            {err}
          </div>
        )}

        {/* Guardrails & Quota Grid */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-[#0D1118] p-5">
            <div className="text-xs text-slate-400">Kill Switch</div>
            <div className="mt-2 flex items-center justify-between">
              <span
                className={`text-lg font-bold ${
                  data?.killSwitchFlag ? "text-rose-400" : "text-emerald-400"
                }`}
              >
                {data?.killSwitchFlag ? "TRIPPED" : "ARMED (OK)"}
              </span>
              <button
                disabled={busy || data?.mode === "remote"}
                onClick={() =>
                  void runAction(
                    { action: "toggle_kill_switch", enable: !data?.killSwitchFlag },
                    "Kill switch toggle"
                  )
                }
                className="rounded-md border border-white/15 px-2.5 py-1 text-xs hover:bg-white/10 disabled:opacity-40"
              >
                {data?.killSwitchFlag ? "Reset" : "Trip"}
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0D1118] p-5">
            <div className="text-xs text-slate-400">Guardrail Streaks</div>
            <div className="mt-2 text-sm font-mono space-y-1">
              <div>Strikes: {data?.guardrails.strikes ?? 0}</div>
              <div>QA Fail Streak: {data?.guardrails.qaFailStreak ?? 0} / 3</div>
              <div>API Error Streak: {data?.guardrails.apiErrorStreak ?? 0} / 5</div>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0D1118] p-5">
            <div className="text-xs text-slate-400">Daily Quota ({data?.quota.date})</div>
            <div className="mt-2 text-sm font-mono space-y-1">
              <div>Uploads: {data?.quota.uploadsToday ?? 0} / 2</div>
              <div>Quota Units: {data?.quota.quotaUsedToday ?? 0} / 10000</div>
              <div>Replies: {data?.quota.repliesToday ?? 0} / 15</div>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0D1118] p-5">
            <div className="text-xs text-slate-400">Analytics Feedback</div>
            <div className="mt-2 text-sm font-mono space-y-1">
              <div>Avg Retention: {data?.analytics?.avgRetentionPct ?? "—"}%</div>
              <div>Avg CTR: {data?.analytics?.avgCtrPct ?? "—"}%</div>
              <div>Best Hours UTC: {data?.analytics?.bestHoursUtc?.join(", ") || "14, 17, 20"}</div>
            </div>
          </div>
        </section>

        {/* Prompt & Multi-Model Studio */}
        <section className="rounded-xl border border-white/10 bg-[#0D1118] p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-white">Prompt &amp; Multi-Model Studio</h2>
              <p className="text-xs text-slate-400">
                Enter a custom topic/narration prompt (or leave blank to auto-scout) and dispatch across multiple models.
              </p>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={dryRun}
                onChange={(e) => setDryRun(e.target.checked)}
                className="accent-amber-400"
              />
              Dry-run mode (no live upload)
            </label>
          </div>

          <div className="mt-4 space-y-4">
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Optional custom prompt or narration (e.g., 'Explain how the 1914 borders triggered World War I in 30 seconds...'). Leave blank to auto-scout trending topics."
              className="w-full rounded-lg border border-white/10 bg-[#07090D] p-3 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
            />

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Script Model</label>
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#07090D] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                >
                  <option value="gemini-2.5-flash">Gemini 2.5 Flash (Fast)</option>
                  <option value="gemini-2.5-pro">Gemini 2.5 Pro (Deep)</option>
                  <option value="gpt-4o-mini">OpenAI GPT-4o Mini</option>
                  <option value="gpt-4o">OpenAI GPT-4o</option>
                  <option value="deterministic-offline">Deterministic Offline (Zero API)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Format</label>
                <select
                  value={format}
                  onChange={(e) => setFormat(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#07090D] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                >
                  <option value="both">Both (9:16 Short + 16:9)</option>
                  <option value="9x16">9:16 Vertical Short</option>
                  <option value="16x9">16:9 YouTube Master</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Narrator Voice</label>
                <select
                  value={voice}
                  onChange={(e) => setVoice(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#07090D] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                >
                  <option value="en-US-AndrewMultilingualNeural">Andrew (Documentary)</option>
                  <option value="en-US-GuyNeural">Guy (Crisp US)</option>
                  <option value="en-GB-RyanNeural">Ryan (British)</option>
                  <option value="en-US-AvaNeural">Ava (Neutral)</option>
                </select>
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-3">
            {["full", "produce", "moderate", "analytics"].map((m) => (
              <button
                key={m}
                disabled={busy}
                onClick={() =>
                  void runAction(
                    { action: "trigger_workflow", mode: m, dryRun, prompt, model, format, voice },
                    `Trigger ${m}`
                  )
                }
                className="rounded-lg bg-amber-400 px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-950 hover:bg-amber-300 disabled:opacity-50"
              >
                Run {m}
              </button>
            ))}
          </div>

          {data?.ghRuns && data.ghRuns.length > 0 && (
            <div className="mt-5 space-y-2">
              <div className="text-xs font-mono text-slate-400">Recent GitHub Workflow Runs</div>
              {data.ghRuns.map((r) => (
                <a
                  key={r.id}
                  href={r.html_url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between rounded-lg border border-white/10 bg-[#07090D] px-3 py-2 text-xs hover:border-amber-400/50"
                >
                  <span className="font-mono">Run #{r.id}</span>
                  <span>
                    {r.status} {r.conclusion ? `(${r.conclusion})` : ""}
                  </span>
                </a>
              ))}
            </div>
          )}
        </section>

        {/* Sensitive Topics Approval Queue */}
        <section className="rounded-xl border border-white/10 bg-[#0D1118] p-6">
          <h2 className="text-lg font-bold text-white">Sensitive Topic Approval Queue</h2>
          {(!data?.queue || data.queue.length === 0) && (
            <p className="mt-2 text-xs text-slate-400">No items awaiting manual approval.</p>
          )}
          <div className="mt-3 space-y-3">
            {data?.queue.map((item) => (
              <div
                key={item.videoId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#07090D] p-3.5"
              >
                <div>
                  <div className="text-sm font-semibold text-white">{item.title}</div>
                  <div className="text-xs font-mono text-amber-400">
                    {item.videoId} • matched: {item.matched.join(", ")}
                  </div>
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
                          void runAction({ action: "approve_video", videoId: item.videoId }, "Approve")
                        }
                        className="rounded-md bg-emerald-400 px-3 py-1 text-xs font-bold text-slate-950"
                      >
                        Approve
                      </button>
                      <button
                        disabled={busy}
                        onClick={() =>
                          void runAction({ action: "reject_video", videoId: item.videoId }, "Reject")
                        }
                        className="rounded-md bg-rose-500/20 px-3 py-1 text-xs font-semibold text-rose-300"
                      >
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Audit Logs */}
        <section className="rounded-xl border border-white/10 bg-[#0D1118] p-6">
          <h2 className="text-lg font-bold text-white">Per-Video Audit Logs</h2>
          {(!data?.recentAudits || data.recentAudits.length === 0) && (
            <p className="mt-2 text-xs text-slate-400">No local audit logs found yet.</p>
          )}
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {data?.recentAudits.map((a) => (
              <div key={a.videoId} className="rounded-lg border border-white/10 bg-[#07090D] p-3.5">
                <div className="text-xs font-mono font-bold text-amber-400">{a.videoId}</div>
                <div className="mt-2 space-y-1 text-xs font-mono text-slate-300">
                  {a.events.map((ev, i) => (
                    <div key={i}>
                      [{ev.stage}] {ev.status}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
