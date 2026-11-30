import { NextResponse } from "next/server";
import { runAutoPost } from "../../../../lib/autoPost";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Building the reel (photos -> video) takes the longest.
export const maxDuration = 300;

// Called daily by the Vercel cron in vercel.json. Vercel sends
// `Authorization: Bearer $CRON_SECRET` when that env var is set.
// Add ?dry=1 to see what it would do without posting anything.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const dry = new URL(req.url).searchParams.get("dry") === "1";
    const outcome = await runAutoPost({ dry });
    return NextResponse.json(outcome, { status: outcome.ok ? 200 : 500 });
  } catch (error: any) {
    console.error("Auto-post cron failed:", error);
    return NextResponse.json({ ok: false, error: error?.message || "Auto-post failed" }, { status: 500 });
  }
}
