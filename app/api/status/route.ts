import { NextResponse } from "next/server";
import { getDashboardStatus } from "@/lib/automationClient";

export async function GET() {
  try {
    const status = await getDashboardStatus();
    return NextResponse.json(status);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load status" },
      { status: 500 }
    );
  }
}
