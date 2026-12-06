import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, signSession, verifyCredentials } from "@/lib/auth";
import { hasSameOrigin } from "@/lib/request-security";

export async function POST(req: NextRequest) {
  try {
    if (!hasSameOrigin(req)) {
      return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
    }
    const body = (await req.json()) as { username?: string; password?: string };
    const username = String(body.username || "").trim();
    const password = String(body.password || "");

    if (!verifyCredentials(username, password)) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    const token = await signSession(username);
    const res = NextResponse.json({ ok: true, user: username });
    res.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Login failed" },
      { status: 500 }
    );
  }
}
