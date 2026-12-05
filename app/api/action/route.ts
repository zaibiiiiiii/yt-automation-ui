import { NextRequest, NextResponse } from "next/server";
import {
  decideQueueItem,
  toggleLocalKillSwitch,
  triggerGitHubWorkflow,
} from "@/lib/automationClient";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action: string;
      mode?: string;
      dryRun?: boolean;
      enable?: boolean;
      videoId?: string;
    };

    if (body.action === "trigger_workflow") {
      const result = await triggerGitHubWorkflow(body.mode || "full", body.dryRun !== false);
      return NextResponse.json(result);
    }
    if (body.action === "toggle_kill_switch") {
      return NextResponse.json(toggleLocalKillSwitch(Boolean(body.enable)));
    }
    if (body.action === "approve_video" && body.videoId) {
      return NextResponse.json(decideQueueItem(body.videoId, true));
    }
    if (body.action === "reject_video" && body.videoId) {
      return NextResponse.json(decideQueueItem(body.videoId, false));
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Action failed" },
      { status: 500 }
    );
  }
}
