import { readFile } from "node:fs/promises";
import path from "node:path";
import type { NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PNG_PATH = path.join(process.cwd(), "public", "og-preview.png");
const GIF_PATH = path.join(process.cwd(), "public", "og-preview.gif");

function prefersStaticPng(userAgent: string): boolean {
  // iMessage's LinkPresentation crawler spoofs facebookexternalhit + Twitterbot
  // alongside Macintosh/Safari, and animates GIF link previews natively.
  if (/Macintosh.*Facebot|AppleCoreMedia/i.test(userAgent)) {
    return false;
  }
  // Telegram includes "(like TwitterBot)" in its UA but supports animated GIFs.
  if (/TelegramBot|Discordbot|Slackbot/i.test(userAgent)) {
    return false;
  }
  // Scrapers that flatten or aggressively recompress animated GIFs into blurry thumbnails.
  return /LinkedInBot|WhatsApp|facebookexternalhit|Facebot|Twitterbot/i.test(
    userAgent,
  );
}

export async function GET(request: NextRequest) {
  const userAgent = request.headers.get("user-agent") ?? "";
  const isStatic = prefersStaticPng(userAgent);
  const body = await readFile(isStatic ? PNG_PATH : GIF_PATH);

  return new Response(body, {
    headers: {
      "Content-Type": isStatic ? "image/png" : "image/gif",
      "Content-Length": String(body.byteLength),
      // Prevent shared CDN caches from serving one crawler's format to another.
      "Cache-Control": "private, no-cache",
      Vary: "User-Agent",
    },
  });
}
