// The picture that goes with a link: in a message's preview (wide) and to send or post by
// itself (tall). A ridge with a flag on it, and what it's about in large letters.

import { ImageResponse } from "next/og";

import { shareLead, shareSize, shareTitle, shareWhen, type Share } from "@/lib/domain/share";
import { summarizeRhythm } from "@/lib/domain/rhythm-summary";

const SKY = "#0b1c15", BACK = "#143026", FRONT = "#1d5a41", INK = "#f4f7f5", SOFT = "#a9bdb3", FLAG = "#34d399";

type Font = { name: string; data: ArrayBuffer; weight: 400 | 600; style: "normal" };
async function font(name: string, weight: 400 | 600): Promise<Font> {
  // The same fonts the app uses. Asked for whole, so what someone wrote is never sent along.
  const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${name.replace(" ", "+")}:wght@${weight}`, { cache: "force-cache" })).text();
  const url = css.match(/src: url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\) format\('(?:truetype|opentype)'\)/)?.[1];
  if (!url) throw new Error("no font");
  return { name, weight, style: "normal", data: await (await fetch(url, { cache: "force-cache" })).arrayBuffer() };
}
let fonts: Promise<Font[] | undefined> | null = null;
/** Without them the picture still comes out, in the one that's built in. */
const loadFonts = () =>
  (fonts ??= Promise.all([font("National Park", 600), font("Geist", 400), font("Geist", 600)]).catch(() => {
    fonts = null;
    return undefined;
  }));

export async function sharePicture(share: Share | null, address: string, size: { width: number; height: number }): Promise<ImageResponse> {
  const tall = size.height > size.width;
  const pad = tall ? 84 : 72;
  const title = share ? shareTitle(share) : "Mission";
  const letters = title.length;
  const big = (letters <= 12 ? 150 : letters <= 22 ? 116 : letters <= 40 ? 88 : 64) * (tall ? 1 : 0.82);
  const unit = share?.it.unit ?? "mi";
  const facts = share
    ? [shareWhen(share), shareSize(share, unit), share.it.place ?? share.adventure?.place].filter((x): x is string => !!x)
    : [];
  const week = tall ? (share?.it.week ?? []).slice(0, 4) : [];
  const ridge = tall ? 400 : 210;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", position: "relative", background: SKY, color: INK, padding: pad, fontFamily: "Geist" }}>
        <svg width={size.width} height={ridge} viewBox="0 0 1080 400" preserveAspectRatio="none" style={{ position: "absolute", left: 0, bottom: 0 }}>
          <path d="M0 250 L150 170 L260 215 L430 90 L560 185 L690 120 L860 215 L1080 110 L1080 400 L0 400 Z" fill={BACK} />
          <path d="M0 330 L180 255 L300 290 L470 215 L600 265 L830 70 L935 180 L1000 165 L1080 235 L1080 400 L0 400 Z" fill={FRONT} />
        </svg>
        <svg width={60} height={70} viewBox="0 0 60 70" style={{ position: "absolute", left: (size.width * 830) / 1080 - 3, bottom: ridge * 0.825 - 4 }}>
          <path d="M3 70 V3" stroke={INK} strokeWidth="5" />
          <path d="M3 4 L52 20 L3 36 Z" fill={FLAG} />
        </svg>
        <div style={{ fontSize: tall ? 44 : 38, color: SOFT }}>{share ? shareLead(share) : "Pick an adventure. Do the weeks that get you there."}</div>
        <div style={{ display: "block", lineClamp: 3, fontFamily: "National Park", fontWeight: 600, fontSize: big, lineHeight: 1.04, marginTop: 14 }}>{title}</div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 28, fontSize: tall ? 46 : 38, gap: 10 }}>
          {share?.kind === "friend" && <div>Pick an adventure and do the weeks that get you there, together.</div>}
          {facts.slice(0, tall ? 3 : 2).map((f) => (
            <div key={f} style={{ display: "block", lineClamp: 1 }}>{f}</div>
          ))}
        </div>
        {week.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", marginTop: 44, fontSize: 38, gap: 14 }}>
            <div style={{ color: SOFT }}>Every week</div>
            {week.map((w, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 40 }}>
                <div style={{ display: "block", lineClamp: 1, flex: 1 }}>{w.name}</div>
                <div style={{ color: SOFT, flexShrink: 0 }}>{summarizeRhythm(w.rhythm)}</div>
              </div>
            ))}
          </div>
        )}
        <div style={{ position: "absolute", left: pad, right: pad, bottom: tall ? 60 : 36, display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <div style={{ fontFamily: "National Park", fontWeight: 600, fontSize: tall ? 56 : 44 }}>{share?.kind === "friend" ? "" : "Mission"}</div>
          <div style={{ fontSize: tall ? 30 : 26 }}>{address}</div>
        </div>
      </div>
    ),
    { ...size, fonts: await loadFonts(), headers: { "Cache-Control": "private, max-age=300" } }
  );
}
