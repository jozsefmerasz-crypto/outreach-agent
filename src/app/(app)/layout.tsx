import Link from "next/link";
import { count, eq } from "drizzle-orm";
import { db, drafts, replies, tasks } from "@/lib/db";
import { logout } from "./actions";
import { NavLink } from "@/components/nav-link";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [[{ n }], [{ unread }], [{ openTasks }]] = await Promise.all([
    db.select({ n: count() }).from(drafts).where(eq(drafts.status, "pending")),
    db.select({ unread: count() }).from(replies).where(eq(replies.read, false)),
    db.select({ openTasks: count() }).from(tasks).where(eq(tasks.status, "open")),
  ]);
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-56 shrink-0 flex-col border-r border-stone-200 bg-white px-3 py-5">
        <Link href="/" className="px-3">
          <div className="text-[11px] font-semibold uppercase tracking-widest text-stone-400">arqsix · dotperspective</div>
          <div className="text-base font-semibold text-stone-900">Outreach agent</div>
        </Link>
        <nav className="mt-6 flex flex-col gap-0.5 text-sm">
          <NavLink href="/">Overview</NavLink>
          <NavLink href="/inbox" badge={unread}>Inbox</NavLink>
          <NavLink href="/campaigns">Campaigns</NavLink>
          <NavLink href="/mailboxes">Mailboxes</NavLink>
          <div className="mt-4 px-3 pb-1 text-[11px] font-semibold uppercase tracking-widest text-stone-400">Own sender (beta)</div>
          <NavLink href="/sequences">Campaigns</NavLink>
          <NavLink href="/tasks" badge={openTasks}>LinkedIn tasks</NavLink>
          <NavLink href="/senders">Sending mailboxes</NavLink>
          <div className="mt-4 px-3 pb-1 text-[11px] font-semibold uppercase tracking-widest text-stone-400">Lead generation</div>
          <NavLink href="/drafts" badge={n}>Approvals</NavLink>
          <NavLink href="/projects">Projects</NavLink>
          <NavLink href="/contacts">Contacts</NavLink>
          <NavLink href="/watchlist">Watchlist</NavLink>
          <div className="mt-4" />
          <NavLink href="/activity">Activity</NavLink>
          <NavLink href="/settings">Settings</NavLink>
        </nav>
        <form action={logout} className="mt-auto px-3">
          <button className="text-xs text-stone-400 hover:text-stone-700">Sign out</button>
        </form>
      </aside>
      <main className="min-w-0 flex-1 px-8 py-8">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
