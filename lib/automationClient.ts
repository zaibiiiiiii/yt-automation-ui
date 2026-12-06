import fs from "node:fs";
import path from "node:path";
import { getConnectedYouTubeChannel } from "./youtube";

function getLocalDir(): string | null {
  const rel = process.env.AUTOMATION_DIR || "../yt-automation";
  const resolved = path.resolve(process.cwd(), rel);
  return fs.existsSync(resolved) ? resolved : null;
}

function readJsonSafe<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
  } catch {
    return fallback;
  }
}

export async function getDashboardStatus(refreshTokenOverride?: string | null) {
  const localDir = getLocalDir();

  const guardrails = localDir
    ? readJsonSafe(path.join(localDir, "state/guardrails.json"), {
        strikes: 0,
        qaFailStreak: 0,
        apiErrorStreak: 0,
        lastAvgRetentionPct: null,
      })
    : { strikes: 0, qaFailStreak: 0, apiErrorStreak: 0, lastAvgRetentionPct: null };

  const killSwitchFlag = localDir
    ? fs.existsSync(path.join(localDir, "state/KILL_SWITCH.flag"))
    : false;

  const quota = localDir
    ? readJsonSafe(path.join(localDir, "state/quota.json"), {
        date: new Date().toISOString().slice(0, 10),
        uploadsToday: 0,
        quotaUsedToday: 0,
        repliesToday: 0,
      })
    : {
        date: new Date().toISOString().slice(0, 10),
        uploadsToday: 0,
        quotaUsedToday: 0,
        repliesToday: 0,
      };

  const analytics = localDir
    ? readJsonSafe(path.join(localDir, "state/analytics_weights.json"), null)
    : null;

  const queue: Array<{ videoId: string; title: string; matched: string[]; approved: boolean }> = [];
  if (localDir) {
    const qDir = path.join(localDir, "queue");
    if (fs.existsSync(qDir)) {
      for (const entry of fs.readdirSync(qDir)) {
        const revPath = path.join(qDir, entry, "review.json");
        if (fs.existsSync(revPath)) {
          const rev = readJsonSafe<{ videoId: string; title: string; matched: string[] }>(revPath, {
            videoId: entry,
            title: entry,
            matched: [],
          });
          queue.push({
            ...rev,
            approved: fs.existsSync(path.join(qDir, entry, "approved.flag")),
          });
        }
      }
    }
  }

  const recentAudits: Array<{ videoId: string; events: unknown[] }> = [];
  if (localDir) {
    const auditDir = path.join(localDir, "logs/audit");
    if (fs.existsSync(auditDir)) {
      const files = fs
        .readdirSync(auditDir)
        .filter((f) => f.endsWith(".jsonl"))
        .slice(-10);
      for (const f of files) {
        const lines = fs
          .readFileSync(path.join(auditDir, f), "utf8")
          .trim()
          .split(/\r?\n/)
          .filter(Boolean)
          .slice(-6)
          .map((l) => JSON.parse(l));
        recentAudits.push({ videoId: f.replace(/\.jsonl$/, ""), events: lines });
      }
    }
  }

  // Optional GitHub Actions recent runs + whether each run has rendered MP4 release assets
  let ghRuns: Array<{
    id: number;
    status: string;
    conclusion: string | null;
    created_at: string;
    url: string;
    hasVideo: boolean;
  }> = [];
  const ghToken = process.env.GITHUB_TOKEN;
  const ghRepo = process.env.GITHUB_REPO;
  if (ghToken && ghRepo) {
    try {
      const [runsRes, relRes] = await Promise.all([
        fetch(`https://api.github.com/repos/${ghRepo}/actions/runs?per_page=8`, {
          headers: { Authorization: `Bearer ${ghToken}`, Accept: "application/vnd.github+json" },
          cache: "no-store",
        }),
        fetch(`https://api.github.com/repos/${ghRepo}/releases?per_page=15`, {
          headers: { Authorization: `Bearer ${ghToken}`, Accept: "application/vnd.github+json" },
          cache: "no-store",
        }),
      ]);
      const releaseTagsWithMp4 = new Set<string>();
      if (relRes.ok) {
        const rels = (await relRes.json()) as Array<{
          tag_name: string;
          assets?: Array<{ name: string }>;
        }>;
        for (const rel of rels) {
          if (rel.assets?.some((a) => a.name.endsWith(".mp4"))) {
            releaseTagsWithMp4.add(rel.tag_name);
          }
        }
      }
      if (runsRes.ok) {
        const data = (await runsRes.json()) as {
          workflow_runs?: Array<{
            id: number;
            status: string;
            conclusion: string | null;
            created_at: string;
            html_url: string;
          }>;
        };
        ghRuns = (data.workflow_runs || []).map((r) => ({
          id: r.id,
          status: r.status,
          conclusion: r.conclusion,
          created_at: r.created_at,
          url: r.html_url,
          hasVideo: releaseTagsWithMp4.has(`run-${r.id}`),
        }));
      }
    } catch {
      // Non-fatal
    }
  }

  const youtube = await getConnectedYouTubeChannel(refreshTokenOverride);

  return {
    mode: localDir ? "local+remote" : "remote",
    youtube,
    killSwitchFlag,
    guardrails,
    quota,
    analytics,
    queue,
    recentAudits,
    ghRuns,
  };
}

export async function triggerGitHubWorkflow(opts: {
  mode: string;
  dryRun: boolean;
  prompt?: string;
  feedback?: string;
  model?: string;
  format?: string;
  voice?: string;
}) {
  const ghToken = process.env.GITHUB_TOKEN;
  const ghRepo = process.env.GITHUB_REPO;
  const workflow = process.env.GITHUB_WORKFLOW || "yt-automation.yml";

  if (!ghToken || !ghRepo) {
    throw new Error("GITHUB_TOKEN and GITHUB_REPO env vars are required to trigger remote runs");
  }

  const res = await fetch(
    `https://api.github.com/repos/${ghRepo}/actions/workflows/${workflow}/dispatches`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ghToken}`,
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        ref: "main",
        inputs: {
          mode: opts.mode,
          dry_run: String(opts.dryRun),
          prompt: opts.prompt || "",
          feedback: opts.feedback || "",
          model: opts.model || "gemini-3.5-flash-lite",
          format: opts.format || "both",
          voice: opts.voice || "en-US-AndrewMultilingualNeural",
        },
      }),
    }
  );

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub dispatch failed (${res.status}): ${text}`);
  }
  return { dispatched: true, ...opts };
}

export function toggleLocalKillSwitch(enable: boolean) {
  const localDir = getLocalDir();
  if (!localDir) {
    throw new Error("Local automation directory not mounted in this serverless environment");
  }
  const flagPath = path.join(localDir, "state/KILL_SWITCH.flag");
  fs.mkdirSync(path.dirname(flagPath), { recursive: true });
  if (enable) {
    fs.writeFileSync(flagPath, `Tripped from Web UI at ${new Date().toISOString()}\n`);
  } else if (fs.existsSync(flagPath)) {
    fs.unlinkSync(flagPath);
  }
  return { killSwitchFlag: enable };
}

export function decideQueueItem(videoId: string, approve: boolean) {
  const localDir = getLocalDir();
  if (!localDir) {
    throw new Error("Local automation directory not mounted");
  }
  const safeId = videoId.replace(/[^a-zA-Z0-9_-]/g, "");
  const qDir = path.join(localDir, "queue", safeId);
  if (!fs.existsSync(qDir)) {
    throw new Error(`Queue item ${safeId} not found`);
  }
  if (approve) {
    fs.writeFileSync(path.join(qDir, "approved.flag"), `Approved via Web UI at ${new Date().toISOString()}\n`);
  } else {
    fs.rmSync(qDir, { recursive: true, force: true });
  }
  return { videoId: safeId, approved: approve };
}
