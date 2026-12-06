import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { isAdmin } from "../../../../lib/adminAuth";
import {
  addSpecialEventMedia,
  deleteSpecialEvent,
  deleteSpecialEventMedia,
  getSpecialEventAdmin,
  listSpecialEventsAdmin,
  reorderSpecialEventMedia,
  saveSpecialEvent,
  setSpecialEventCaption,
} from "../../../../lib/specialEvents";
import { mediaConfigured } from "../../../../lib/media";
import { specialEventPath } from "../../../../lib/specialEventPath";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * Special events admin (one-off tournaments, charity nights, etc. with their own recap and photos).
 * Admin password only: the photo-uploader password does not open this route.
 *
 * Body: { password, action, ... } with action one of
 *   list | get | save | delete | addMedia | caption | reorder | deleteMedia
 */

const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });

/** Refresh the public pages that show events so a change is visible straight away. */
function refreshSite(slug?: string) {
  try {
    revalidatePath("/recaps");
    revalidatePath("/sitemap.xml");
    if (slug) revalidatePath(specialEventPath(slug));
  } catch {
    /* the pages also refresh on their own every few minutes */
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    if (!isAdmin(body?.password)) return bad("Invalid password", 401);

    switch (body.action) {
      case "list":
        return NextResponse.json({ ok: true, events: await listSpecialEventsAdmin(), mediaConfigured: mediaConfigured() });

      case "get": {
        const found = await getSpecialEventAdmin(String(body.id || ""));
        if (!found) return bad("That event no longer exists.", 404);
        return NextResponse.json({ ok: true, ...found, mediaConfigured: mediaConfigured() });
      }

      case "save": {
        const e = body.event || {};
        const saved = await saveSpecialEvent({
          id: e.id ? String(e.id) : undefined,
          title: e.title,
          event_date: e.event_date,
          location: e.location,
          format: e.format,
          body: e.body,
          excerpt: e.excerpt,
          published: !!e.published,
          slug: e.slug,
        });
        refreshSite(saved.slug);
        // If the address changed, the old page is gone too.
        if (e.previousSlug && e.previousSlug !== saved.slug) refreshSite(String(e.previousSlug));
        return NextResponse.json({ ok: true, event: saved });
      }

      case "delete": {
        const gone = await deleteSpecialEvent(String(body.id || ""));
        refreshSite(gone?.slug);
        return NextResponse.json({ ok: true });
      }

      case "addMedia": {
        const items = Array.isArray(body.items) ? body.items : [];
        if (!body.eventId || !items.length) return bad("No files to save.");
        const media = await addSpecialEventMedia(
          String(body.eventId),
          items.map((i: any) => ({
            url: String(i.url),
            pathname: String(i.pathname),
            kind: i.kind === "video" ? "video" : "photo",
          }))
        );
        const found = await getSpecialEventAdmin(String(body.eventId));
        refreshSite(found?.event.slug);
        return NextResponse.json({ ok: true, media });
      }

      case "caption":
        await setSpecialEventCaption(String(body.id || ""), String(body.caption ?? ""));
        return NextResponse.json({ ok: true });

      case "reorder": {
        const ids: string[] = Array.isArray(body.ids) ? body.ids.map(String) : [];
        await reorderSpecialEventMedia(String(body.eventId || ""), ids);
        const found = await getSpecialEventAdmin(String(body.eventId || ""));
        refreshSite(found?.event.slug);
        return NextResponse.json({ ok: true });
      }

      case "deleteMedia": {
        const gone = await deleteSpecialEventMedia(String(body.id || ""));
        if (gone) {
          const found = await getSpecialEventAdmin(gone.event_id);
          refreshSite(found?.event.slug);
        }
        return NextResponse.json({ ok: true });
      }

      default:
        return bad("Unknown action.");
    }
  } catch (error: any) {
    return bad(error?.message || "Request failed", 500);
  }
}
