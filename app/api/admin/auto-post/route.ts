import { NextResponse } from "next/server";
import { getAutoPostSettings, planAutoPost, runAutoPost, saveAutoPostSettings } from "../../../../lib/autoPost";
import { listMedia } from "../../../../lib/media";
import { getSavedRecap } from "../../../../lib/recapStore";
import { buildReel } from "../../../../lib/reel";
import { isAdmin } from "../../../../lib/adminAuth";

export const runtime = "nodejs";
export const maxDuration = 300;

const fail = (error: string, status = 500) => NextResponse.json({ ok: false, error }, { status });

export async function POST(req: Request) {
  try {
    const body = await req.json();
    if (!isAdmin(body?.password)) return fail("Invalid password", 401);

    if (body.action === "get") {
      const settings = await getAutoPostSettings();
      const plan = settings.tableMissing ? null : await planAutoPost(settings).catch(() => null);
      return NextResponse.json({ ok: true, settings, plan });
    }

    if (body.action === "save") {
      const settings = await saveAutoPostSettings({
        enabled: body.enabled,
        facebook: body.facebook,
        instagram: body.instagram,
        style: body.style,
        delay_hours: body.delay_hours,
      });
      return NextResponse.json({ ok: true, settings, plan: await planAutoPost(settings).catch(() => null) });
    }

    // Build the reel for one week and hand back its link, without posting anything.
    if (body.action === "preview") {
      const season = String(body.season || "").trim();
      const week = Number(body.week);
      if (!season || !week) return fail("Pick a season and week.", 400);
      const media = (await listMedia({ season, week })).map((m) => ({ url: m.url, kind: m.kind }));
      const recap = await getSavedRecap(season, week);
      const reel = await buildReel(season, week, recap?.body || "", media);
      return NextResponse.json({ ok: true, reel });
    }

    // "dry" reports what would be posted; "run" posts the newest published recap now.
    if (body.action === "check" || body.action === "run") {
      const outcome = await runAutoPost({ dry: body.action === "check", manual: true });
      return NextResponse.json({ ...outcome, settings: await getAutoPostSettings() });
    }

    return fail("Unknown action.", 400);
  } catch (error: any) {
    return fail(error?.message || "Automatic posting failed");
  }
}
