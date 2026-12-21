import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { randomBytes } from "node:crypto";
import { authUrl } from "@/lib/gmail";

/** Starts Google OAuth for a sending mailbox. Behind the app login (middleware). */
export async function GET(req: Request) {
  const hint = new URL(req.url).searchParams.get("email") ?? undefined;
  const state = randomBytes(16).toString("hex");
  (await cookies()).set("g_oauth_state", state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/api/google" });
  return NextResponse.redirect(authUrl(state, hint));
}
