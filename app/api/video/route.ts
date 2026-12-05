import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const runId = req.nextUrl.searchParams.get("runId");
  const format = req.nextUrl.searchParams.get("format") || "9x16";
  const download = req.nextUrl.searchParams.get("download") === "1";

  const ghToken = process.env.GITHUB_TOKEN;
  const ghRepo = process.env.GITHUB_REPO;

  if (!runId || !ghToken || !ghRepo) {
    return NextResponse.json({ error: "Missing runId or GitHub config" }, { status: 400 });
  }

  try {
    const relRes = await fetch(
      `https://api.github.com/repos/${ghRepo}/releases/tags/run-${encodeURIComponent(runId)}`,
      {
        headers: {
          Authorization: `Bearer ${ghToken}`,
          Accept: "application/vnd.github+json",
        },
        cache: "no-store",
      }
    );

    if (!relRes.ok) {
      return NextResponse.json(
        { error: "No rendered MP4 found for this run yet. Create a new video or wait for it to finish." },
        { status: 404 }
      );
    }

    const rel = (await relRes.json()) as {
      assets?: Array<{ id: number; name: string; url: string; size: number }>;
    };
    const assets = rel.assets || [];
    const target =
      assets.find((a) => a.name.includes(format) && a.name.endsWith(".mp4")) ||
      assets.find((a) => a.name.endsWith(".mp4"));

    if (!target) {
      return NextResponse.json({ error: "No MP4 asset in this run" }, { status: 404 });
    }

    const reqHeaders: Record<string, string> = {
      Authorization: `Bearer ${ghToken}`,
      Accept: "application/octet-stream",
    };
    const range = req.headers.get("range");
    if (range) reqHeaders.Range = range;

    const vidRes = await fetch(target.url, { headers: reqHeaders });
    if (!vidRes.ok && vidRes.status !== 206) {
      return NextResponse.json({ error: "Failed to stream video" }, { status: 502 });
    }

    const headers = new Headers();
    headers.set("Content-Type", "video/mp4");
    headers.set("Accept-Ranges", "bytes");
    const cl = vidRes.headers.get("content-length");
    const cr = vidRes.headers.get("content-range");
    if (cl) headers.set("Content-Length", cl);
    if (cr) headers.set("Content-Range", cr);
    if (download) {
      headers.set("Content-Disposition", `attachment; filename="${target.name}"`);
    }

    return new NextResponse(vidRes.body, {
      status: vidRes.status,
      headers,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Stream error" },
      { status: 500 }
    );
  }
}
