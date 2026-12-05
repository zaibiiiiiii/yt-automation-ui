import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  const clientId = process.env.YT_CLIENT_ID;
  const clientSecret = process.env.YT_CLIENT_SECRET;

  if (!code || !clientId || !clientSecret) {
    return NextResponse.json({ error: "Missing OAuth code or client credentials" }, { status: 400 });
  }

  const redirectUri = `${req.nextUrl.origin}/api/youtube/callback`;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });

  const data = (await res.json()) as { refresh_token?: string; error?: string; error_description?: string };
  if (!res.ok || !data.refresh_token) {
    return NextResponse.json(
      { error: data.error_description || data.error || "Failed to obtain refresh token" },
      { status: 400 }
    );
  }

  const html = `<!doctype html>
<html><body style="background:#07090D;color:#F4F6FA;font-family:system-ui;padding:40px;max-width:680px;margin:auto">
  <h2 style="color:#F5B700">YouTube Connected!</h2>
  <p>Copy this <strong>YT_REFRESH_TOKEN</strong> and save it in Vercel Environment Variables and GitHub Actions Secrets:</p>
  <pre style="background:#0D1118;padding:16px;border-radius:10px;border:1px solid #333;overflow-x:auto">${data.refresh_token}</pre>
  <a href="/" style="display:inline-block;margin-top:20px;padding:10px 20px;background:#F5B700;color:#07090D;font-weight:bold;border-radius:8px;text-decoration:none">Back to Video Studio</a>
</body></html>`;

  return new NextResponse(html, { status: 200, headers: { "Content-Type": "text/html" } });
}
