import Link from "next/link";

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-stone-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-stone-500">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-xl border border-stone-200 bg-white p-5 ${className}`}>{children}</div>;
}

const tones: Record<string, string> = {
  gray: "bg-stone-100 text-stone-700",
  blue: "bg-sky-50 text-sky-800 ring-1 ring-sky-200",
  green: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200",
  amber: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
  red: "bg-red-50 text-red-700 ring-1 ring-red-200",
  violet: "bg-violet-50 text-violet-800 ring-1 ring-violet-200",
};

export function Badge({ children, tone = "gray" }: { children: React.ReactNode; tone?: keyof typeof tones }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

const statusTone: Record<string, keyof typeof tones> = {
  new: "blue", researching: "amber", contacts_found: "green", no_contacts: "gray", skipped: "gray", error: "red",
  pending: "amber", approved: "blue", pushed: "green", push_failed: "red", rejected: "gray",
  enriching: "amber", found: "green", not_found: "gray", failed: "red",
  running: "amber", ok: "green",
};
const statusLabel: Record<string, string> = {
  new: "New", researching: "Researching", contacts_found: "Contacts found", no_contacts: "No contacts", skipped: "Skipped", error: "Error",
  pending: "Awaiting approval", approved: "Approved", pushed: "In campaign", push_failed: "Push failed", rejected: "Rejected",
  enriching: "Finding email", found: "Email found", not_found: "No email", failed: "Lookup failed", running: "Running", ok: "Done",
};
export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return <Badge tone={statusTone[status] ?? "gray"}>{label ?? statusLabel[status] ?? status}</Badge>;
}

export function BrandBadge({ brand }: { brand: string | null }) {
  if (!brand) return null;
  return <Badge tone={brand === "arqsix" ? "violet" : "blue"}>{brand === "arqsix" ? "arqsix" : "dotperspective"}</Badge>;
}

export function Stat({ label, value, href, hint }: { label: string; value: number | string; href?: string; hint?: string }) {
  const inner = (
    <div className="rounded-xl border border-stone-200 bg-white p-5 transition hover:border-stone-400">
      <div className="text-sm text-stone-500">{label}</div>
      <div className="mt-1 text-3xl font-semibold tabular-nums text-stone-900">{value}</div>
      {hint && <div className="mt-1 text-xs text-stone-400">{hint}</div>}
    </div>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl border border-dashed border-stone-300 p-10 text-center text-sm text-stone-500">{children}</div>;
}

export function ago(d: Date | string | null) {
  if (!d) return "";
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

export function ExternalLink({ href, children }: { href: string | null; children: React.ReactNode }) {
  if (!href) return null;
  return <a href={href} target="_blank" rel="noreferrer noopener" className="text-sky-700 underline-offset-2 hover:underline">{children}</a>;
}
