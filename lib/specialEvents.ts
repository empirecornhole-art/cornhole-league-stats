import { del } from "@vercel/blob";
import { getSupabaseAdmin } from "./supabaseAdmin";
import { mediaToken } from "./media";
import { recapExcerpt } from "./recapPages";
import { cleanSlug, specialEventSlug } from "./specialEventPath";
import { useDevMock, mockSpecialEvents } from "./devMock";

/**
 * Special events: one-off tournaments, charity nights and special blind draws, each with its own
 * recap and photos. They are separate from the weekly league (nothing here touches league events,
 * standings, week recaps or week photos). The recap text is the same plain text with emoji
 * headings the weekly recaps use, so it renders with the same component.
 *
 * Drafts are only visible in admin; published events show under Recaps -> Special events.
 */

export type SpecialEventRow = {
  id: string;
  slug: string;
  title: string;
  event_date: string; // YYYY-MM-DD
  location: string;
  format: string;
  body: string;
  excerpt: string;
  published: boolean;
  created_at: string;
  updated_at: string;
};

export type SpecialEventMediaRow = {
  id: string;
  event_id: string;
  kind: "photo" | "video";
  url: string;
  pathname: string;
  caption: string;
  sort_order: number;
};

export type SpecialEventInput = {
  id?: string;
  title: string;
  event_date: string;
  location?: string;
  format?: string;
  body?: string;
  excerpt?: string;
  published?: boolean;
  slug?: string;
};

export type SpecialEventPhoto = { id: string; url: string; caption: string };

/** What the public pages show for one published event. */
export type SpecialEventPage = {
  id: string;
  slug: string;
  title: string;
  date: string; // YYYY-MM-DD
  location: string;
  format: string;
  body: string;
  excerpt: string;
  updated: string;
  photos: SpecialEventPhoto[];
};

const TABLE_HINT =
  "The special events tables haven't been created yet. Run the special-events.sql script in Supabase first.";

function wrap(error: any) {
  if (/special_events?|special_event_media|schema cache|does not exist/i.test(error?.message || "")) return new Error(TABLE_HINT);
  return error;
}

const COLUMNS = "id,slug,title,event_date,location,format,body,excerpt,published,created_at,updated_at";

// ---------- Admin ----------

export async function listSpecialEventsAdmin(): Promise<(SpecialEventRow & { photo_count: number })[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.from("special_events").select(COLUMNS).order("event_date", { ascending: false });
  if (error) throw wrap(error);
  const events = (data || []) as SpecialEventRow[];

  const counts = new Map<string, number>();
  if (events.length) {
    const { data: media, error: mErr } = await supabase.from("special_event_media").select("event_id");
    if (mErr) throw wrap(mErr);
    for (const m of media || []) counts.set(m.event_id, (counts.get(m.event_id) || 0) + 1);
  }
  return events.map((e) => ({ ...e, photo_count: counts.get(e.id) || 0 }));
}

export async function getSpecialEventAdmin(id: string): Promise<{ event: SpecialEventRow; media: SpecialEventMediaRow[] } | null> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.from("special_events").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) throw wrap(error);
  if (!data) return null;
  const { data: media, error: mErr } = await supabase
    .from("special_event_media")
    .select("*")
    .eq("event_id", id)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (mErr) throw wrap(mErr);
  return { event: data as SpecialEventRow, media: (media || []) as SpecialEventMediaRow[] };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Creates (no id) or updates (id) an event. Returns the saved row. */
export async function saveSpecialEvent(input: SpecialEventInput): Promise<SpecialEventRow> {
  const title = String(input.title || "").trim();
  const date = String(input.event_date || "").trim();
  if (!title) throw new Error("Give the event a title.");
  if (!DATE_RE.test(date)) throw new Error("Pick the event date.");

  const supabase = getSupabaseAdmin();
  const fields = {
    title,
    event_date: date,
    location: String(input.location ?? "").trim(),
    format: String(input.format ?? "").trim(),
    body: String(input.body ?? ""),
    excerpt: String(input.excerpt ?? "").trim(),
    published: !!input.published,
    updated_at: new Date().toISOString(),
  };
  if (fields.published && !fields.body.trim()) throw new Error("Add the recap text before publishing.");

  const slug = cleanSlug(String(input.slug || "")) || specialEventSlug(title, date);
  if (!slug) throw new Error("The address for this event came out empty. Give it a title with letters or numbers.");

  const duplicate = /duplicate key|unique/i;

  if (input.id) {
    // The address of a published event never changes by accident: the slug is only updated when asked.
    const patch: Record<string, any> = { ...fields };
    if (input.slug) patch.slug = slug;
    const { data, error } = await supabase.from("special_events").update(patch).eq("id", input.id).select(COLUMNS).single();
    if (error) throw duplicate.test(error.message || "") ? new Error("Another event already uses that address. Change the slug.") : wrap(error);
    return data as SpecialEventRow;
  }

  const { data, error } = await supabase.from("special_events").insert({ ...fields, slug }).select(COLUMNS).single();
  if (error) throw duplicate.test(error.message || "") ? new Error("An event with that address already exists. Change the slug.") : wrap(error);
  return data as SpecialEventRow;
}

export async function deleteSpecialEvent(id: string): Promise<{ slug: string } | null> {
  const supabase = getSupabaseAdmin();
  const { data: event, error } = await supabase.from("special_events").select("slug").eq("id", id).maybeSingle();
  if (error) throw wrap(error);
  if (!event) return null;
  const { data: media } = await supabase.from("special_event_media").select("url").eq("event_id", id);
  const { error: delErr } = await supabase.from("special_events").delete().eq("id", id); // media rows cascade
  if (delErr) throw wrap(delErr);
  // Best effort: the rows are already gone, so a failed file delete isn't fatal.
  for (const m of media || []) {
    try {
      await del(m.url, { token: mediaToken() });
    } catch {
      /* leave the orphaned file */
    }
  }
  return { slug: event.slug };
}

export async function addSpecialEventMedia(
  eventId: string,
  items: { url: string; pathname: string; kind: "photo" | "video"; caption?: string }[]
): Promise<SpecialEventMediaRow[]> {
  const supabase = getSupabaseAdmin();
  const { data: existing, error: eErr } = await supabase.from("special_event_media").select("sort_order").eq("event_id", eventId);
  if (eErr) throw wrap(eErr);
  let order = (existing || []).reduce((m, r) => Math.max(m, r.sort_order), -1) + 1;
  const rows = items.map((i) => ({
    event_id: eventId,
    kind: i.kind,
    url: i.url,
    pathname: i.pathname,
    caption: (i.caption || "").trim(),
    sort_order: order++,
  }));
  const { data, error } = await supabase.from("special_event_media").insert(rows).select("*");
  if (error) throw wrap(error);
  return (data || []) as SpecialEventMediaRow[];
}

export async function setSpecialEventCaption(id: string, caption: string) {
  const { error } = await getSupabaseAdmin().from("special_event_media").update({ caption: caption.trim() }).eq("id", id);
  if (error) throw wrap(error);
}

/** Puts an event's media in the given order (ids first to last). */
export async function reorderSpecialEventMedia(eventId: string, ids: string[]) {
  const supabase = getSupabaseAdmin();
  for (let i = 0; i < ids.length; i++) {
    const { error } = await supabase.from("special_event_media").update({ sort_order: i }).eq("id", ids[i]).eq("event_id", eventId);
    if (error) throw wrap(error);
  }
}

export async function deleteSpecialEventMedia(id: string): Promise<{ event_id: string } | null> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.from("special_event_media").select("url,event_id").eq("id", id).maybeSingle();
  if (error) throw wrap(error);
  if (!data) return null;
  const { error: delErr } = await supabase.from("special_event_media").delete().eq("id", id);
  if (delErr) throw wrap(delErr);
  try {
    await del(data.url, { token: mediaToken() });
  } catch {
    /* leave the orphaned file */
  }
  return { event_id: data.event_id };
}

// ---------- Public ----------

const newestFirst = (a: SpecialEventPage, b: SpecialEventPage) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0);

/** Every published special event with a recap, newest first. Throws if the data source is unavailable. */
export async function listSpecialEventPages(): Promise<SpecialEventPage[]> {
  if (useDevMock()) return mockSpecialEvents();

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.from("special_events").select(COLUMNS).eq("published", true);
  if (error) throw wrap(error);
  const events = ((data || []) as SpecialEventRow[]).filter((e) => e.body.trim());
  if (!events.length) return [];

  const { data: media, error: mErr } = await supabase
    .from("special_event_media")
    .select("id,event_id,kind,url,caption,sort_order,created_at")
    .in("event_id", events.map((e) => e.id))
    .eq("kind", "photo")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (mErr) throw wrap(mErr);

  return events
    .map(
      (e): SpecialEventPage => ({
        id: e.id,
        slug: e.slug,
        title: e.title,
        date: e.event_date,
        location: e.location,
        format: e.format,
        body: e.body,
        excerpt: e.excerpt || recapExcerpt(e.body),
        updated: e.updated_at,
        photos: (media || []).filter((m) => m.event_id === e.id).map((m) => ({ id: m.id, url: m.url, caption: m.caption })),
      })
    )
    .sort(newestFirst);
}

/** One published event plus its neighbours in time (older = prev, newer = next); null if there's no such event. */
export async function getSpecialEventPage(slug: string) {
  const all = await listSpecialEventPages();
  const index = all.findIndex((e) => e.slug === slug);
  if (index < 0) return null;
  return {
    event: all[index],
    newer: index > 0 ? all[index - 1] : null,
    older: index < all.length - 1 ? all[index + 1] : null,
  };
}
