import { NextRequest, NextResponse } from "next/server";
import { getYouTubeAccessTokenFromEnv } from "@/lib/youtube";

/**
 * Direct publish from Web UI: fetches the rendered MP4 from the private GitHub Release
 * and uploads it directly to the connected YouTube channel via YouTube Data API v3.
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      runId: number;
      format?: "9x16" | "16x9";
      title?: string;
      description?: string;
      privacyStatus?: "private" | "unlisted" | "public";
    };

    const token = await getYouTubeAccessTokenFromEnv();
    if (!token) {
      return NextResponse.json(
        { error: "YouTube is not connected. Add YT_CLIENT_ID, YT_CLIENT_SECRET, and YT_REFRESH_TOKEN in Vercel." },
        { status: 400 }
      );
    }

    const ghToken = process.env.GITHUB_TOKEN;
    const ghRepo = process.env.GITHUB_REPO;
    if (!ghToken || !ghRepo || !body.runId) {
      return NextResponse.json({ error: "Missing runId or GitHub config" }, { status: 400 });
    }

    const relRes = await fetch(
      `https://api.github.com/repos/${ghRepo}/releases/tags/run-${body.runId}`,
      { headers: { Authorization: `Bearer ${ghToken}`, Accept: "application/vnd.github+json" } }
    );
    if (!relRes.ok) {
      return NextResponse.json({ error: "Video release not found for this run" }, { status: 404 });
    }
    const rel = (await relRes.json()) as { assets?: Array<{ name: string; url: string }> };
    const fmt = body.format || "9x16";
    const asset =
      rel.assets?.find((a) => a.name.includes(fmt) && a.name.endsWith(".mp4")) ||
      rel.assets?.find((a) => a.name.endsWith(".mp4"));
    if (!asset) {
      return NextResponse.json({ error: "No MP4 asset found" }, { status: 404 });
    }

    const vidRes = await fetch(asset.url, {
      headers: { Authorization: `Bearer ${ghToken}`, Accept: "application/octet-stream" },
    });
    if (!vidRes.ok) {
      return NextResponse.json({ error: "Failed to fetch rendered MP4" }, { status: 502 });
    }
    const videoBuf = Buffer.from(await vidRes.arrayBuffer());

    const metadata = {
      snippet: {
        title: (body.title || `Automated Documentary #${body.runId}`).slice(0, 100),
        description:
          body.description ||
          "Produced with Video Studio.\n\nDisclosure: Narration and editing include synthetic/AI-assisted media.",
        categoryId: "27",
      },
      status: {
        privacyStatus: body.privacyStatus || "private",
        selfDeclaredMadeForKids: false,
        containsSyntheticMedia: true,
      },
    };

    const boundary = `----yt_pub_${Date.now()}`;
    const head = Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
        metadata
      )}\r\n--${boundary}\r\nContent-Type: video/mp4\r\n\r\n`
    );
    const tail = Buffer.from(`\r\n--${boundary}--`);
    const multipart = Buffer.concat([head, videoBuf, tail]);

    const ytRes = await fetch(
      "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=multipart&part=snippet,status",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": `multipart/related; boundary=${boundary}`,
          "Content-Length": String(multipart.length),
        },
        body: multipart,
      }
    );

    const ytJson = (await ytRes.json()) as { id?: string; error?: { message?: string } };
    if (!ytRes.ok || !ytJson.id) {
      return NextResponse.json(
        { error: ytJson.error?.message || "YouTube upload failed" },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      youtubeVideoId: ytJson.id,
      url: `https://www.youtube.com/watch?v=${ytJson.id}`,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Publish failed" },
      { status: 500 }
    );
  }
}
