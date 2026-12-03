import sharp from "sharp";
import { brandAssets, download, photoFrame, renderCard, shell, titleCard, uploadPublic } from "./reel";
import { recapCardFacts } from "./recapCard";
import { recapSlug } from "./recapPath";
import { SITE_URL } from "./site";
import type { EventRow } from "./events";
import type { HomeStandings } from "./homeStandings";

/**
 * The extra weekly posts that follow the recap: a Story card, a "photo of the week",
 * a standings card and a next-event reminder. Each function makes the picture, uploads
 * it to the public media store and returns its URL. Only event-level facts go on any
 * card (placings, records, dates), never per-player stat lines.
 */

const FEED_W = 1080;
const FEED_H = 1350; // 4:5, the tallest feed shape Instagram accepts

const orange = "#f04a22";
const muted = "#c9c5bf";

async function jpeg(png: Buffer) {
  return sharp(png).jpeg({ quality: 92 }).toBuffer();
}

/** The vertical champions card, posted as an Instagram and Facebook Story. */
export async function buildStoryImage(season: string, week: number, recapBody: string): Promise<string> {
  const card = await jpeg(await titleCard(season, week, recapCardFacts(recapBody)));
  return uploadPublic(`social/story-${recapSlug(season, week)}.jpg`, card, "image/jpeg");
}

/** One of the week's photos, fitted to a 4:5 feed shape (phone photos are often too tall for Instagram as-is). */
export async function buildPhotoOfWeek(season: string, week: number, photoUrl: string): Promise<string> {
  const frame = await photoFrame(await download(photoUrl), FEED_W, FEED_H);
  return uploadPublic(`social/photo-${recapSlug(season, week)}.jpg`, frame, "image/jpeg");
}

/** Season standings by placing only: rank and name, no points or stat lines. */
export async function renderStandings(season: string, week: number, standings: HomeStandings): Promise<Buffer> {
  const { logoSrc, anton } = await brandAssets();
  const rows = standings.rows.slice(0, 5);
  const card = await renderCard(
    <div style={shell}>
      <div style={{ display: "flex", width: 18, height: "100%", background: orange }} />
      <div style={{ display: "flex", flexDirection: "column", flex: 1, padding: "90px 80px 80px 80px" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logoSrc} width={130} height={130} style={{ objectFit: "contain" }} alt="" />
        <div style={{ display: "flex", fontFamily: "Anton", fontSize: 44, letterSpacing: 6, color: orange, textTransform: "uppercase", marginTop: 44 }}>
          {season} · Through Week {week}
        </div>
        <div style={{ display: "flex", fontFamily: "Anton", fontSize: 150, lineHeight: 1, marginTop: 14, textTransform: "uppercase" }}>On the board</div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 56 }}>
          {rows.map((row, i) => (
            <div key={`${i}-${row.name}`} style={{ display: "flex", alignItems: "center", marginTop: i ? 22 : 0 }}>
              <div style={{ display: "flex", width: 110, fontFamily: "Anton", fontSize: 76, color: i === 0 ? orange : muted }}>{i + 1}</div>
              <div style={{ display: "flex", fontFamily: "Anton", fontSize: 72, textTransform: "uppercase", whiteSpace: "nowrap", overflow: "hidden", maxWidth: 800 }}>
                {row.name}
              </div>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", flex: 1 }} />
        <div style={{ display: "flex", fontSize: 40, color: muted }}>{standings.playerCount} players on the board</div>
        <div style={{ display: "flex", fontSize: 44, marginTop: 14 }}>Full standings at empirecornhole.com</div>
      </div>
    </div>,
    anton,
    FEED_W,
    FEED_H
  );
  return jpeg(card);
}

/** e.g. "2026-12-04" -> "Thursday, Dec 4" */
export function longDay(eventDate: string): string {
  const m = String(eventDate || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return "";
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12)).toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** "Next game night" card: the date, start time and place for the upcoming event. */
export async function renderReminder(event: EventRow): Promise<Buffer> {
  const { logoSrc, anton } = await brandAssets();
  const when = [longDay(event.event_date), event.time].filter(Boolean);
  const card = await renderCard(
    <div style={shell}>
      <div style={{ display: "flex", width: 18, height: "100%", background: orange }} />
      <div style={{ display: "flex", flexDirection: "column", flex: 1, padding: "100px 80px 80px 80px" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logoSrc} width={150} height={150} style={{ objectFit: "contain" }} alt="" />
        <div style={{ display: "flex", fontFamily: "Anton", fontSize: 46, letterSpacing: 6, color: orange, textTransform: "uppercase", marginTop: 56 }}>
          Next game night
        </div>
        <div style={{ display: "flex", fontFamily: "Anton", fontSize: 128, lineHeight: 1.02, marginTop: 18, textTransform: "uppercase" }}>
          {event.title || "Game night"}
        </div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 60 }}>
          {when.map((line) => (
            <div key={line} style={{ display: "flex", fontFamily: "Anton", fontSize: 70, textTransform: "uppercase", marginTop: 8 }}>
              {line}
            </div>
          ))}
          {event.location && <div style={{ display: "flex", fontSize: 46, color: muted, marginTop: 22 }}>{event.location}</div>}
        </div>
        <div style={{ display: "flex", flex: 1 }} />
        <div style={{ display: "flex", fontFamily: "Anton", fontSize: 58, textTransform: "uppercase", color: orange }}>No team? No problem.</div>
        <div style={{ display: "flex", fontSize: 44, marginTop: 12 }}>Sign up at empirecornhole.com</div>
      </div>
    </div>,
    anton,
    FEED_W,
    FEED_H
  );
  return jpeg(card);
}

// ---- captions ----

// Facebook captions carry a link; Instagram captions can't have clickable links, so they point to the bio instead.
export type Captions = { facebook: string; instagram: string };

function both(body: string[], linkLabel: string, url: string): Captions {
  return {
    facebook: [...body, "", `${linkLabel}: ${url}`].join("\n"),
    instagram: [...body, "", `${linkLabel}: link in bio (empirecornhole.com)`].join("\n"),
  };
}

export function reminderCaptions(event: EventRow): Captions {
  const when = [longDay(event.event_date), event.time].filter(Boolean).join(" at ");
  const body = [`🌽 ${event.title || "Game night"} is coming up: ${when}.`];
  if (event.location) body.push(`📍 ${event.location}`);
  body.push("", "No team? No problem. Show up and we'll pair you up. Four rounds, a new partner every game.");
  return both(body, "Details and sign-up", event.register_url || `${SITE_URL}/events`);
}

export function standingsCaptions(season: string, week: number): Captions {
  return both([`📊 ${season} standings through Week ${week}. See where you stand.`], "Full standings", `${SITE_URL}/leagues`);
}

export function photoCaptions(season: string, week: number, caption: string, recapUrl: string): Captions {
  return both([caption || `📸 ${season}, Week ${week}. Where every bag counts.`], "Full recap and more photos", recapUrl);
}

export function highlightCaptions(season: string, week: number, recapUrl: string): Captions {
  return both([`🎥 Highlights from ${season}, Week ${week}.`], "Full recap and results", recapUrl);
}

export async function buildStandingsImage(season: string, week: number, standings: HomeStandings): Promise<string> {
  return uploadPublic(`social/standings-${recapSlug(season, week)}.jpg`, await renderStandings(season, week, standings), "image/jpeg");
}

export async function buildReminderImage(event: EventRow): Promise<string> {
  return uploadPublic(`social/reminder-${event.id}.jpg`, await renderReminder(event), "image/jpeg");
}
