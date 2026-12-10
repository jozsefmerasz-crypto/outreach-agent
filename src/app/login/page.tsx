import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createSession, safeEqual, SESSION_COOKIE } from "@/lib/auth";

async function login(formData: FormData) {
  "use server";
  const password = String(formData.get("password") ?? "");
  const expected = process.env.APP_PASSWORD ?? "";
  if (!expected || !safeEqual(password, expected)) redirect("/login?error=1");
  (await cookies()).set(SESSION_COOKIE, await createSession(), {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 30 * 86400,
  });
  redirect("/");
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="min-h-screen grid place-items-center bg-stone-50">
      <form action={login} className="w-80 space-y-4 rounded-xl border border-stone-200 bg-white p-8 shadow-sm">
        <div>
          <div className="text-xs font-semibold uppercase tracking-widest text-stone-500">arqsix · dotperspective</div>
          <h1 className="mt-1 text-xl font-semibold text-stone-900">Outreach agent</h1>
        </div>
        <input name="password" type="password" placeholder="Password" autoFocus required
          className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none" />
        {error && <p className="text-sm text-red-600">Wrong password.</p>}
        <button className="w-full rounded-md bg-stone-900 px-3 py-2 text-sm font-medium text-white hover:bg-stone-700">Sign in</button>
      </form>
    </main>
  );
}
