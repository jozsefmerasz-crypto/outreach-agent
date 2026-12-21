import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { db, mailboxes } from "@/lib/db";
import { exchangeCode, GMAIL_SCOPES } from "@/lib/gmail";
import { encrypt } from "@/lib/crypto";
import { safeEqual } from "@/lib/auth";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = (msg: string) => NextResponse.redirect(new URL(`/senders?msg=${encodeURIComponent(msg)}`, url));
  const jar = await cookies();
  const state = jar.get("g_oauth_state")?.value ?? "";
  jar.delete("g_oauth_state");
  if (!state || !safeEqual(state, url.searchParams.get("state") ?? "")) return back("Sign-in expired, please try again.");
  if (url.searchParams.get("error")) return back(`Google said: ${url.searchParams.get("error")}`);
  const granted = (url.searchParams.get("scope") ?? "").split(" ");
  if (!GMAIL_SCOPES.filter((s) => s.startsWith("https://www.googleapis.com/auth/gmail")).every((s) => granted.includes(s)))
    return back("Please allow both sending and reading mail.");

  const { refreshToken, email, name } = await exchangeCode(url.searchParams.get("code") ?? "");
  if (!refreshToken) return back("Google did not return a refresh token. Remove the app's access in the Google account and try again.");
  const domain = email.split("@")[1];
  const brand = domain.includes("dotp") ? "dotperspective" : "arqsix";
  await db.insert(mailboxes).values({ email, fromName: name || email, domain, brand, refreshTokenEnc: encrypt(refreshToken), status: "connected" })
    .onConflictDoUpdate({ target: mailboxes.email, set: { refreshTokenEnc: encrypt(refreshToken), status: "connected", statusReason: null } });
  return back(`Connected ${email}`);
}
