import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { chmod, copyFile, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ImageResponse } from "next/og";
import { put } from "@vercel/blob";
import sharp from "sharp";
import ffmpegStatic from "ffmpeg-static";
import { mediaToken } from "./media";
import { recapCardFacts, type RecapCardFacts } from "./recapCard";
import { recapSlug } from "./recapPath";

/**
 * Builds a vertical (1080x1920) slideshow video of a week: a title card with the
 * champions, the week's photos and short clips, then a closing card. It is the
 * "Reel" the automatic poster sends to Instagram and Facebook.
 *
 * Runs in a server function: photos are prepared with sharp, each slide becomes a
 * short clip with ffmpeg, the clips are joined, and the result is uploaded to the
 * public media store so Meta can fetch it by URL. Only event-level facts go on the
 * title card (placings and records), never per-player stat lines.
 */

const W = 1080;
const H = 1920;
const FPS = 30;
const CARD_SECONDS = 3;
const PHOTO_SECONDS = 2.4;
const CLIP_SECONDS = 5;
const MAX_PHOTOS = 10;
const MAX_CLIPS = 3;
const MAX_CLIP_BYTES = 250 * 1024 * 1024;

export type ReelMedia = { url: string; kind: "photo" | "video" };
export type ReelResult = { url: string; seconds: number; photos: number; clips: number };

// ---- ffmpeg ----

let ffmpegReady: string | null = null;

/** Path to a runnable ffmpeg. On the server the packaged binary is copied to /tmp and marked executable. */
async function ffmpegBinary(): Promise<string> {
  if (ffmpegReady) return ffmpegReady;
  const packaged = ffmpegStatic as unknown as string | null;
  if (!packaged) throw new Error("ffmpeg isn't available on this server (the ffmpeg-static package didn't install a binary).");
  if (process.platform === "win32") return (ffmpegReady = packaged);
  const target = path.join(os.tmpdir(), "ffmpeg-bin");
  try {
    await stat(target);
  } catch {
    await copyFile(packaged, target);
  }
  await chmod(target, 0o755);
  return (ffmpegReady = target);
}

async function ffmpeg(args: string[]) {
  const bin = await ffmpegBinary();
  await new Promise<void>((resolve, reject) => {
    const child = spawn(bin, ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    child.stderr.on("data", (d) => (err = (err + d).slice(-1500)));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg failed (${code}): ${err.trim()}`))));
  });
}

// ---- title and closing cards (same look as the share card) ----

async function brandAssets() {
  const logo = await readFile(path.join(process.cwd(), "public", "ec-logo.png"));
  const anton = await readFile(path.join(process.cwd(), "app", "fonts", "anton-400.ttf"));
  return { logoSrc: `data:image/png;base64,${logo.toString("base64")}`, anton };
}

async function renderCard(element: React.ReactElement, anton: Buffer): Promise<Buffer> {
  const res = new ImageResponse(element, { width: W, height: H, fonts: [{ name: "Anton", data: anton, weight: 400, style: "normal" }] });
  return Buffer.from(await res.arrayBuffer());
}

const shell = { width: "100%", height: "100%", display: "flex", background: "#070707", color: "#f5f5f0", fontFamily: "sans-serif" } as const;

async function titleCard(season: string, week: number, facts: RecapCardFacts): Promise<Buffer> {
  const { logoSrc, anton } = await brandAssets();
  const rows: { label: string; value: string; note: string }[] = [];
  if (facts.switchChampion) rows.push({ label: "Switch", value: facts.switchChampion.name, note: facts.switchChampion.record });
  if (facts.blindChampions) rows.push({ label: "Blind Draw", value: facts.blindChampions.team, note: facts.blindChampions.record });

  return renderCard(
    <div style={shell}>
      <div style={{ display: "flex", width: 18, height: "100%", background: "#f04a22" }} />
      <div style={{ display: "flex", flexDirection: "column", flex: 1, padding: "150px 80px 120px 80px" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logoSrc} width={170} height={170} style={{ objectFit: "contain" }} alt="" />
        <div style={{ display: "flex", fontFamily: "Anton", fontSize: 46, letterSpacing: 6, color: "#f04a22", textTransform: "uppercase", marginTop: 60 }}>
          {season} · Week {week}
        </div>
        <div style={{ display: "flex", fontFamily: "Anton", fontSize: 230, lineHeight: 1, marginTop: 20, textTransform: "uppercase" }}>Week {week}</div>
        <div style={{ display: "flex", fontFamily: "Anton", fontSize: 150, lineHeight: 1, textTransform: "uppercase", color: "#f04a22" }}>Recap</div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 90 }}>
          {rows.map((row) => (
            <div key={row.label} style={{ display: "flex", flexDirection: "column", marginTop: 34 }}>
              <div style={{ display: "flex", fontFamily: "Anton", fontSize: 40, letterSpacing: 5, color: "#f04a22", textTransform: "uppercase" }}>{row.label}</div>
              <div style={{ display: "flex", alignItems: "baseline", marginTop: 6 }}>
                <div style={{ display: "flex", fontFamily: "Anton", fontSize: 68, lineHeight: 1.05 }}>{row.value}</div>
                {row.note && <div style={{ display: "flex", fontSize: 44, color: "#c9c5bf", marginLeft: 26 }}>{row.note}</div>}
              </div>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", flex: 1 }} />
        <div style={{ display: "flex", fontSize: 38, color: "#c9c5bf" }}>Empire Cornhole League · New Berlin, NY</div>
      </div>
    </div>,
    anton
  );
}

async function closingCard(): Promise<Buffer> {
  const { logoSrc, anton } = await brandAssets();
  return renderCard(
    <div style={{ ...shell, flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={logoSrc} width={360} height={360} style={{ objectFit: "contain" }} alt="" />
      <div style={{ display: "flex", fontFamily: "Anton", fontSize: 110, lineHeight: 1.05, textTransform: "uppercase", marginTop: 70 }}>Full recap</div>
      <div style={{ display: "flex", fontFamily: "Anton", fontSize: 110, lineHeight: 1.05, textTransform: "uppercase", color: "#f04a22" }}>& standings</div>
      <div style={{ display: "flex", fontSize: 56, color: "#f5f5f0", marginTop: 70 }}>empirecornhole.com</div>
      <div style={{ display: "flex", fontSize: 40, color: "#c9c5bf", marginTop: 26 }}>Follow @empirecornhole</div>
    </div>,
    anton
  );
}

// ---- slides ----

/** A photo on a 1080x1920 frame: upright, fitted inside, over a dimmed blurred copy of itself. */
async function photoFrame(input: Buffer): Promise<Buffer> {
  const upright = await sharp(input).rotate().toBuffer();
  const background = await sharp(upright).resize(W, H, { fit: "cover" }).blur(38).modulate({ brightness: 0.55 }).toBuffer();
  const foreground = await sharp(upright).resize(W, H, { fit: "inside", withoutEnlargement: false }).toBuffer();
  return sharp(background).composite([{ input: foreground, gravity: "centre" }]).jpeg({ quality: 90 }).toBuffer();
}

async function download(url: string): Promise<Buffer> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Couldn't download ${url} (${res.status}).`);
  return Buffer.from(await res.arrayBuffer());
}

async function downloadToFile(url: string, file: string) {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok || !res.body) throw new Error(`Couldn't download ${url} (${res.status}).`);
  const size = Number(res.headers.get("content-length") || 0);
  if (size > MAX_CLIP_BYTES) throw new Error("A video clip is too large to use in the reel.");
  await pipeline(Readable.fromWeb(res.body as any), createWriteStream(file));
}

const videoArgs = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p", "-r", String(FPS), "-an"];

async function stillClip(image: string, out: string, seconds: number) {
  const frames = Math.round(seconds * FPS);
  const fade = 7;
  await ffmpeg([
    "-loop", "1", "-framerate", String(FPS), "-t", String(seconds), "-i", image,
    "-vf", `fade=t=in:s=0:n=${fade},fade=t=out:s=${frames - fade}:n=${fade},format=yuv420p`,
    ...videoArgs, out,
  ]);
}

async function videoClip(input: string, out: string) {
  await ffmpeg([
    "-t", String(CLIP_SECONDS), "-i", input,
    "-vf", `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:black,fps=${FPS},setsar=1,fade=t=in:s=0:n=6,format=yuv420p`,
    ...videoArgs, out,
  ]);
}

// ---- the reel ----

/**
 * Makes the reel and uploads it. `media` is the week's files in display order.
 * Needs at least one photo or clip; throws a plain-English error if it can't build one.
 */
export async function buildReel(season: string, week: number, recapBody: string, media: ReelMedia[]): Promise<ReelResult> {
  const token = mediaToken();
  if (!token) throw new Error("Photo/video storage isn't set up (MEDIA_READ_WRITE_TOKEN), so there's nowhere to put the reel.");
  const made = await renderReel(season, week, recapBody, media);
  const blob = await put(`reels/${recapSlug(season, week)}.mp4`, made.buffer, {
    access: "public",
    contentType: "video/mp4",
    token,
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 60,
  });
  return { url: blob.url, seconds: made.seconds, photos: made.photos, clips: made.clips };
}

/** Renders the reel to an MP4 in memory (no upload). */
export async function renderReel(
  season: string,
  week: number,
  recapBody: string,
  media: ReelMedia[]
): Promise<{ buffer: Buffer; seconds: number; photos: number; clips: number }> {
  const chosen: ReelMedia[] = [];
  for (const m of media) {
    const count = chosen.filter((c) => c.kind === m.kind).length;
    if (count < (m.kind === "photo" ? MAX_PHOTOS : MAX_CLIPS)) chosen.push(m);
  }
  if (!chosen.length) throw new Error("There are no photos or videos for this week to build a reel from.");

  const dir = await mkdtemp(path.join(os.tmpdir(), "reel-"));
  try {
    const segments: string[] = [];
    let seconds = 0;
    let photosUsed = 0;
    let clipsUsed = 0;
    const add = (file: string, length: number) => {
      segments.push(file);
      seconds += length;
    };

    const intro = path.join(dir, "intro.jpg");
    await writeFile(intro, await sharp(await titleCard(season, week, recapCardFacts(recapBody))).jpeg({ quality: 92 }).toBuffer());
    await stillClip(intro, path.join(dir, "s000.mp4"), CARD_SECONDS);
    add(path.join(dir, "s000.mp4"), CARD_SECONDS);

    let i = 1;
    for (const item of chosen) {
      const name = String(i++).padStart(3, "0");
      const out = path.join(dir, `s${name}.mp4`);
      try {
        if (item.kind === "photo") {
          const frame = path.join(dir, `p${name}.jpg`);
          await writeFile(frame, await photoFrame(await download(item.url)));
          await stillClip(frame, out, PHOTO_SECONDS);
          add(out, PHOTO_SECONDS);
          photosUsed++;
        } else {
          const source = path.join(dir, `v${name}.src`);
          await downloadToFile(item.url, source);
          await videoClip(source, out);
          add(out, CLIP_SECONDS);
          clipsUsed++;
          await rm(source, { force: true });
        }
      } catch (error) {
        // One bad file shouldn't sink the whole reel.
        console.error("Reel: skipped a file:", item.url, error);
      }
    }
    if (segments.length < 2) throw new Error("None of the week's photos or videos could be used for the reel.");

    const outro = path.join(dir, "outro.jpg");
    await writeFile(outro, await sharp(await closingCard()).jpeg({ quality: 92 }).toBuffer());
    await stillClip(outro, path.join(dir, "s999.mp4"), CARD_SECONDS);
    add(path.join(dir, "s999.mp4"), CARD_SECONDS);

    const list = path.join(dir, "list.txt");
    await writeFile(list, segments.map((s) => `file '${s.replace(/\\/g, "/")}'`).join("\n"));
    const joined = path.join(dir, "reel.mp4");
    // Instagram is happiest with an audio track, so add a silent one.
    await ffmpeg([
      "-f", "concat", "-safe", "0", "-i", list,
      "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100",
      "-shortest", "-c:v", "copy", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", joined,
    ]);

    return { buffer: await readFile(joined), seconds: Math.round(seconds), photos: photosUsed, clips: clipsUsed };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
