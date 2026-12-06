"use client";

import { useEffect, useState } from "react";
import { upload } from "@vercel/blob/client";
import PhotoThumb from "../site/PhotoThumb";
import RecapBody from "../site/RecapBody";
import { prepareImage, slug as slugify } from "./uploadHelpers";
import { specialEventPath, specialEventSlug } from "../../lib/specialEventPath";

type EventRow = {
  id: string;
  slug: string;
  title: string;
  event_date: string;
  location: string;
  format: string;
  body: string;
  excerpt: string;
  published: boolean;
  updated_at: string;
  photo_count?: number;
};

type Media = { id: string; event_id: string; kind: "photo" | "video"; url: string; caption: string; sort_order: number };

type Form = {
  id?: string;
  title: string;
  event_date: string;
  location: string;
  format: string;
  slug: string;
  body: string;
  excerpt: string;
  published: boolean;
};

const EMPTY: Form = { title: "", event_date: "", location: "", format: "", slug: "", body: "", excerpt: "", published: false };

const inputClass =
  "mt-2 block w-full rounded-xl border border-white/10 bg-brand-bg px-4 py-3 font-sans text-sm text-brand-text";

function formatWhen(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

function formatDay(date: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!m) return date;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function CaptionInput({ media, onSave }: { media: Media; onSave: (id: string, caption: string) => Promise<void> }) {
  const [value, setValue] = useState(media.caption);
  const [saved, setSaved] = useState(true);
  return (
    <input
      className="mt-2 block w-full rounded-lg border border-white/10 bg-brand-panel px-3 py-2 font-sans text-xs text-brand-text"
      value={value}
      placeholder="Caption (optional)"
      onChange={(e) => {
        setValue(e.target.value);
        setSaved(false);
      }}
      onBlur={async () => {
        if (saved) return;
        await onSave(media.id, value);
        setSaved(true);
      }}
    />
  );
}

export default function SpecialEventsTab({ password }: { password: string }) {
  const [events, setEvents] = useState<EventRow[] | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [saved, setSaved] = useState<EventRow | null>(null); // the row as last saved, for "unsaved changes"
  const [media, setMedia] = useState<Media[]>([]);
  const [mediaConfigured, setMediaConfigured] = useState(true);
  const [preview, setPreview] = useState(false);
  const [slugTouched, setSlugTouched] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<Record<string, number>>({});

  async function api(body: Record<string, any>) {
    const res = await fetch("/api/admin/special-events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password, ...body }),
    });
    const data = await res.json().catch(() => ({ ok: false, error: "Unexpected response from server." }));
    if (!res.ok || !data.ok) throw new Error(data.error || "Request failed.");
    return data;
  }

  async function loadList() {
    try {
      const data = await api({ action: "list" });
      setEvents(data.events || []);
      setMediaConfigured(!!data.mediaConfigured);
    } catch (err: any) {
      setEvents([]);
      setMessage(err.message);
    }
  }

  useEffect(() => {
    loadList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function startNew() {
    setMessage("");
    setForm({ ...EMPTY });
    setSaved(null);
    setMedia([]);
    setPreview(false);
    setSlugTouched(false);
  }

  async function open(id: string) {
    setMessage("");
    setBusy(true);
    try {
      const data = await api({ action: "get", id });
      const e: EventRow = data.event;
      setForm({
        id: e.id,
        title: e.title,
        event_date: e.event_date,
        location: e.location,
        format: e.format,
        slug: e.slug,
        body: e.body,
        excerpt: e.excerpt,
        published: e.published,
      });
      setSaved(e);
      setMedia(data.media || []);
      setMediaConfigured(!!data.mediaConfigured);
      setPreview(false);
      setSlugTouched(true);
    } catch (err: any) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  function close() {
    setForm(null);
    setSaved(null);
    setMedia([]);
    setMessage("");
    loadList();
  }

  function update(patch: Partial<Form>) {
    setForm((f) => (f ? { ...f, ...patch } : f));
  }

  // The address follows the title and date until it is edited by hand or the event is first saved.
  function onTitleOrDate(patch: Partial<Form>) {
    setForm((f) => {
      if (!f) return f;
      const next = { ...f, ...patch };
      if (!slugTouched && !f.id) next.slug = specialEventSlug(next.title, next.event_date);
      return next;
    });
  }

  async function save(published: boolean) {
    if (!form) return;
    setMessage("");
    setBusy(true);
    try {
      const data = await api({
        action: "save",
        event: { ...form, published, previousSlug: saved?.slug },
      });
      const e: EventRow = data.event;
      setSaved(e);
      setForm({ ...form, id: e.id, slug: e.slug, published: e.published });
      setSlugTouched(true);
      setMessage(
        published
          ? `Published. It's live at ${specialEventPath(e.slug)}.`
          : saved?.published
            ? "Unpublished. It's saved as a draft and no longer shows on the site."
            : "Draft saved. It isn't visible on the site."
      );
    } catch (err: any) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!form?.id) return;
    if (!window.confirm(`Delete "${form.title}" and all of its photos? This can't be undone.`)) return;
    setBusy(true);
    try {
      await api({ action: "delete", id: form.id });
      close();
    } catch (err: any) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleFiles(files: FileList | null) {
    if (!files?.length || !form?.id) return;
    setMessage("");
    setBusy(true);
    const uploaded: { url: string; pathname: string; kind: "photo" }[] = [];
    const failed: string[] = [];

    for (const raw of Array.from(files)) {
      const file = await prepareImage(raw);
      if (!file.type.startsWith("image/")) {
        failed.push(`${file.name} (not a photo)`);
        continue;
      }
      try {
        const blob = await upload(`media/events/${slugify(form.slug)}/${file.name}`, file, {
          access: "public",
          handleUploadUrl: "/api/admin/media/upload",
          clientPayload: JSON.stringify({ password }),
          onUploadProgress: ({ percentage }) => setProgress((p) => ({ ...p, [file.name]: Math.round(percentage) })),
        });
        uploaded.push({ url: blob.url, pathname: blob.pathname, kind: "photo" });
      } catch (err: any) {
        failed.push(`${file.name} (${err.message})`);
      }
    }

    try {
      const lines: string[] = [];
      if (uploaded.length) {
        const data = await api({ action: "addMedia", eventId: form.id, items: uploaded });
        setMedia((current) => [...current, ...(data.media || [])]);
        lines.push(
          `${uploaded.length} photo${uploaded.length === 1 ? "" : "s"} added.` +
            (saved?.published ? " They're live on the event page now." : " They'll show once the event is published.")
        );
      }
      if (failed.length) lines.push(`Couldn't upload: ${failed.join("; ")}`);
      setMessage(lines.join("\n"));
    } catch (err: any) {
      setMessage(err.message);
    } finally {
      setProgress({});
      setBusy(false);
    }
  }

  async function saveCaption(id: string, caption: string) {
    try {
      await api({ action: "caption", id, caption });
    } catch (err: any) {
      setMessage(err.message);
    }
  }

  async function removeMedia(item: Media) {
    if (!window.confirm("Delete this photo from the site? This can't be undone.")) return;
    try {
      await api({ action: "deleteMedia", id: item.id });
      setMedia((current) => current.filter((m) => m.id !== item.id));
    } catch (err: any) {
      setMessage(err.message);
    }
  }

  async function move(index: number, by: -1 | 1) {
    const to = index + by;
    if (!form?.id || to < 0 || to >= media.length) return;
    const next = [...media];
    [next[index], next[to]] = [next[to], next[index]];
    setMedia(next);
    try {
      await api({ action: "reorder", eventId: form.id, ids: next.map((m) => m.id) });
    } catch (err: any) {
      setMessage(err.message);
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setMessage("Copied.");
    } catch {
      setMessage("Couldn't copy. Select the text and copy it by hand.");
    }
  }

  // ---------- List ----------
  if (!form) {
    return (
      <div>
        <p className="font-sans text-sm text-brand-textSecondary">
          One-off events that aren&apos;t a normal league night: tournaments, charity nights, special blind draws. Each one gets its own
          recap page and photos under Recaps, separate from the weekly standings. Paste in the recap written from the event folder
          (<code>drafts/events/&lt;event&gt;/recap.md</code>), add photos, and publish.
        </p>

        <button type="button" onClick={startNew} className="btn-primary mt-5">
          New special event
        </button>

        {message && (
          <div className="mt-5 whitespace-pre-wrap rounded-2xl bg-brand-bg p-4 font-sans text-sm text-brand-textSecondary">{message}</div>
        )}

        <div className="mt-6 space-y-3">
          {events === null && <p className="font-sans text-sm text-brand-textMuted">Loading...</p>}
          {events?.length === 0 && !message && (
            <p className="font-sans text-sm text-brand-textMuted">No special events yet. Start one with the button above.</p>
          )}
          {events?.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => open(e.id)}
              disabled={busy}
              className="flex w-full flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-brand-bg p-4 text-left transition-colors duration-150 hover:bg-brand-raised"
            >
              <span>
                <span className="block font-display text-xl uppercase leading-tight text-brand-text">{e.title}</span>
                <span className="mt-1 block font-sans text-xs text-brand-textMuted">
                  {formatDay(e.event_date)}
                  {e.location ? ` · ${e.location}` : ""} · {e.photo_count || 0} photo{e.photo_count === 1 ? "" : "s"}
                </span>
              </span>
              <span
                className={`rounded-full px-3 py-1 font-sans text-xs font-bold uppercase ${
                  e.published ? "bg-brand-orange text-brand-bg" : "bg-white/10 text-brand-textSecondary"
                }`}
              >
                {e.published ? "Published" : "Draft"}
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // ---------- Editor ----------
  const unsaved =
    !saved ||
    saved.title !== form.title ||
    saved.event_date !== form.event_date ||
    saved.location !== form.location ||
    saved.format !== form.format ||
    saved.slug !== form.slug ||
    saved.body !== form.body ||
    saved.excerpt !== form.excerpt;
  const isPublished = !!saved?.published;
  const slugLocked = isPublished; // a published address only changes after unpublishing

  return (
    <div>
      <button type="button" onClick={close} className="font-sans text-sm font-bold text-brand-orange underline-offset-4 hover:underline">
        &larr; All special events
      </button>

      <p className="mt-3 font-sans text-xs text-brand-textMuted">
        {!saved
          ? "New event. Not saved yet."
          : unsaved
            ? "Unsaved changes."
            : isPublished
              ? `Published on the site. Saved ${formatWhen(saved.updated_at)}.`
              : `Saved as a draft (not on the site). ${formatWhen(saved.updated_at)}`}
      </p>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="block sm:col-span-2">
          <span className="field-label">Event name</span>
          <input
            className={inputClass}
            value={form.title}
            onChange={(e) => onTitleOrDate({ title: e.target.value })}
            placeholder="Mohawk Valley Regional"
          />
        </label>
        <label className="block">
          <span className="field-label">Date</span>
          <input className={inputClass} type="date" value={form.event_date} onChange={(e) => onTitleOrDate({ event_date: e.target.value })} />
        </label>
        <label className="block">
          <span className="field-label">Location (optional)</span>
          <input className={inputClass} value={form.location} onChange={(e) => update({ location: e.target.value })} placeholder="Pittsfield Fire Department" />
        </label>
        <label className="block">
          <span className="field-label">Format (optional)</span>
          <input className={inputClass} value={form.format} onChange={(e) => update({ format: e.target.value })} placeholder="Doubles and singles" />
        </label>
        <label className="block">
          <span className="field-label">Page address</span>
          <input
            className={inputClass}
            value={form.slug}
            disabled={slugLocked}
            onChange={(e) => {
              setSlugTouched(true);
              update({ slug: e.target.value });
            }}
            placeholder="2026-11-mohawk-valley-regional"
          />
          <span className="mt-1 block font-sans text-xs text-brand-textFaint">
            {slugLocked ? "Locked while published, so shared links keep working. Unpublish to change it." : `${specialEventPath(form.slug || "…")}`}
          </span>
        </label>
        <label className="block sm:col-span-2">
          <span className="field-label">One-line summary (optional)</span>
          <input
            className={inputClass}
            value={form.excerpt}
            onChange={(e) => update({ excerpt: e.target.value })}
            placeholder="Leave blank to use the first plain sentence of the recap"
          />
          <span className="mt-1 block font-sans text-xs text-brand-textFaint">Used as the page description and the preview line on Facebook and Google.</span>
        </label>
      </div>

      <div className="mt-5 rounded-2xl bg-brand-bg p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h4 className="font-display text-lg uppercase text-brand-text">Recap</h4>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setPreview((p) => !p)}
              className="rounded-full border border-white/20 px-4 py-2 font-sans text-xs font-bold uppercase text-brand-text hover:bg-white/10"
            >
              {preview ? "Edit text" : "Preview"}
            </button>
            <button type="button" onClick={() => copy(form.body)} disabled={!form.body.trim()} className="btn-primary disabled:opacity-50">
              Copy text
            </button>
          </div>
        </div>

        {preview ? (
          <div className="mt-3 rounded-lg bg-brand-panel p-4 md:p-6">
            {form.body.trim() ? <RecapBody text={form.body} headingLevel={3} /> : <p className="font-sans text-sm text-brand-textMuted">Nothing to preview yet.</p>}
          </div>
        ) : (
          <>
            <textarea
              value={form.body}
              onChange={(e) => update({ body: e.target.value })}
              rows={Math.min(60, Math.max(12, form.body.split("\n").length + 1))}
              placeholder="Paste the post from recap.md here (everything between the two lines)."
              className="mt-3 block w-full rounded-lg border border-white/10 bg-brand-panel px-4 py-3 font-sans text-sm leading-relaxed text-brand-text"
            />
            <p className="mt-1 font-sans text-xs text-brand-textFaint">{form.body.length} characters. Edit freely.</p>
          </>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => save(true)} disabled={busy} className="btn-primary disabled:opacity-60">
          {isPublished ? "Update published event" : "Publish to website"}
        </button>
        <button
          type="button"
          onClick={() => save(false)}
          disabled={busy || (!unsaved && !isPublished)}
          className="rounded-full border border-white/20 px-5 py-2 font-sans text-xs font-bold uppercase text-brand-text hover:bg-white/10 disabled:opacity-40"
        >
          {isPublished ? "Unpublish (keep as draft)" : "Save draft"}
        </button>
        {isPublished && saved && (
          <a href={specialEventPath(saved.slug)} target="_blank" rel="noopener noreferrer" className="font-sans text-sm font-bold text-brand-orange underline-offset-4 hover:underline">
            View on site
          </a>
        )}
        {form.id && (
          <button type="button" onClick={remove} disabled={busy} className="ml-auto font-sans text-xs font-bold uppercase text-red-400 hover:text-red-300 disabled:opacity-40">
            Delete event
          </button>
        )}
      </div>

      {message && (
        <div className="mt-5 whitespace-pre-wrap rounded-2xl bg-brand-bg p-4 font-sans text-sm text-brand-textSecondary">{message}</div>
      )}

      <div className="mt-8">
        <h4 className="font-display text-lg uppercase text-brand-text">Photos</h4>
        {!form.id ? (
          <p className="mt-2 font-sans text-sm text-brand-textMuted">Save the event first (as a draft is fine), then add photos here.</p>
        ) : !mediaConfigured ? (
          <p className="mt-2 font-sans text-sm text-brand-textSecondary">
            Photo storage isn&apos;t set up yet (missing MEDIA_READ_WRITE_TOKEN). Set it up from the Photos &amp; video tab first.
          </p>
        ) : (
          <>
            <label className="mt-3 block">
              <span className="field-label">Add photos to this event</span>
              <input
                type="file"
                multiple
                accept="image/*"
                disabled={busy}
                onChange={(e) => {
                  handleFiles(e.target.files);
                  e.target.value = "";
                }}
                className="mt-2 block w-full rounded-xl border border-white/10 bg-brand-bg px-4 py-3 font-sans text-sm text-brand-text file:mr-4 file:rounded-full file:border-0 file:bg-brand-orange file:px-4 file:py-2 file:font-sans file:text-xs file:font-bold file:uppercase file:text-brand-bg"
              />
            </label>
            {Object.keys(progress).length > 0 && (
              <div className="mt-3 space-y-1 font-sans text-xs text-brand-textSecondary">
                {Object.entries(progress).map(([name, pct]) => (
                  <div key={name}>
                    {name}: {pct}%
                  </div>
                ))}
              </div>
            )}

            <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3">
              {media.length === 0 && <p className="col-span-full font-sans text-sm text-brand-textMuted">No photos yet.</p>}
              {media.map((item, i) => (
                <div key={item.id} className="rounded-xl border border-white/10 bg-brand-bg p-2">
                  <div className="aspect-square w-full overflow-hidden rounded-lg">
                    <PhotoThumb src={item.url} alt={item.caption || "Event photo"} width={384} />
                  </div>
                  <CaptionInput media={item} onSave={saveCaption} />
                  <div className="mt-2 flex items-center gap-3 font-sans text-xs font-bold uppercase">
                    <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move earlier" className="text-brand-textSecondary hover:text-brand-text disabled:opacity-30">
                      &larr; Earlier
                    </button>
                    <button type="button" onClick={() => move(i, 1)} disabled={i === media.length - 1} aria-label="Move later" className="text-brand-textSecondary hover:text-brand-text disabled:opacity-30">
                      Later &rarr;
                    </button>
                    <button type="button" onClick={() => removeMedia(item)} className="ml-auto text-red-400 hover:text-red-300">
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
