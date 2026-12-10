"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLink({ href, children, badge }: { href: string; children: React.ReactNode; badge?: number }) {
  const path = usePathname();
  const active = href === "/" ? path === "/" : path.startsWith(href);
  return (
    <Link href={href} className={`flex items-center justify-between rounded-md px-3 py-1.5 ${active ? "bg-stone-100 font-medium text-stone-900" : "text-stone-600 hover:bg-stone-50 hover:text-stone-900"}`}>
      {children}
      {!!badge && <span className="rounded-full bg-amber-500 px-1.5 text-xs font-semibold text-white">{badge}</span>}
    </Link>
  );
}
