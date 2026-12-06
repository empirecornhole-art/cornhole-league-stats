import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { getSpecialEventPage } from "../../../../lib/specialEvents";
import { eventCardRows } from "../../../../lib/eventCard";
import { formatLongDate } from "../../../../lib/format";

export const runtime = "nodejs";

// A designed share card for one special event: its name, date and the winners.
// Used as the event page's preview image (Facebook, iMessage, etc.).
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  let page = null;
  try {
    page = await getSpecialEventPage(slug);
  } catch {
    page = null;
  }
  if (!page) return Response.redirect(new URL("/og", request.url), 307);

  const { event } = page;
  const rows = eventCardRows(event.body);
  const logo = await readFile(path.join(process.cwd(), "public", "ec-logo.png"));
  // Anton (SIL Open Font License, see app/fonts/Anton-OFL.txt): the site's headline font.
  const anton = await readFile(path.join(process.cwd(), "app", "fonts", "anton-400.ttf"));
  const logoSrc = `data:image/png;base64,${logo.toString("base64")}`;

  // Long names get a smaller headline so they stay on two lines.
  const titleSize = event.title.length > 44 ? 80 : event.title.length > 28 ? 100 : 124;
  const eyebrow = [formatLongDate(event.date), event.location?.split(",")[0].trim()].filter(Boolean).join(" · ");

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          background: "#070707",
          color: "#f5f5f0",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", width: 14, height: "100%", background: "#f04a22" }} />
        <div style={{ display: "flex", flexDirection: "column", flex: 1, padding: "56px 70px 48px 64px" }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logoSrc} width={92} height={92} style={{ objectFit: "contain" }} alt="" />
            <div style={{ display: "flex", flexDirection: "column", marginLeft: 22 }}>
              <div style={{ display: "flex", fontFamily: "Anton", fontSize: 32, letterSpacing: 4, color: "#f04a22", textTransform: "uppercase" }}>
                Special event{eyebrow ? ` · ${eyebrow}` : ""}
              </div>
              <div style={{ display: "flex", fontSize: 24, color: "#c9c5bf", marginTop: 4 }}>Empire Cornhole League · New Berlin, NY</div>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              fontFamily: "Anton",
              fontSize: titleSize,
              lineHeight: 1.02,
              marginTop: 36,
              textTransform: "uppercase",
              maxHeight: titleSize * 2.1,
              overflow: "hidden",
            }}
          >
            {event.title}
          </div>

          {rows.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", marginTop: 34 }}>
              {rows.map((row) => (
                <div key={row.label} style={{ display: "flex", alignItems: "center", marginTop: 12 }}>
                  <div
                    style={{
                      display: "flex",
                      width: 250,
                      fontFamily: "Anton",
                      fontSize: 30,
                      letterSpacing: 3,
                      color: "#f04a22",
                      textTransform: "uppercase",
                    }}
                  >
                    {row.label}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      maxWidth: 700,
                      fontFamily: "Anton",
                      fontSize: 48,
                      letterSpacing: 1,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {row.value}
                  </div>
                  {row.note && <div style={{ display: "flex", fontSize: 30, color: "#c9c5bf", marginLeft: 22 }}>{row.note}</div>}
                </div>
              ))}
            </div>
          ) : (
            <div style={{ display: "flex", fontSize: 38, marginTop: 36, color: "#c9c5bf" }}>Results · Recap · Photos</div>
          )}
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      fonts: [{ name: "Anton", data: anton, weight: 400, style: "normal" }],
      headers: { "Cache-Control": "public, max-age=300, s-maxage=300, stale-while-revalidate=86400" },
    }
  );
}
