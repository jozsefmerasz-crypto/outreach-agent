"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "@/app/(app)/actions";

/** Button that runs a server action and shows its result underneath. */
export function ActionButton({ action, label, busyLabel, variant = "primary", confirm: confirmText }: {
  action: () => Promise<ActionResult | void>;
  label: string;
  busyLabel?: string;
  variant?: "primary" | "secondary" | "danger";
  confirm?: string;
}) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  const styles = {
    primary: "bg-stone-900 text-white hover:bg-stone-700",
    secondary: "border border-stone-300 bg-white text-stone-800 hover:bg-stone-50",
    danger: "border border-red-200 bg-white text-red-700 hover:bg-red-50",
  }[variant];
  return (
    <div className="flex flex-col items-start gap-1">
      <button
        disabled={pending}
        onClick={() => {
          if (confirmText && !window.confirm(confirmText)) return;
          setResult(null);
          start(async () => { const r = await action(); if (r) setResult(r); });
        }}
        className={`rounded-md px-3 py-1.5 text-sm font-medium disabled:opacity-60 ${styles}`}
      >
        {pending ? (busyLabel ?? "Working…") : label}
      </button>
      {result && <p className={`max-w-md text-xs ${result.ok ? "text-emerald-700" : "text-red-600"}`}>{result.message}</p>}
    </div>
  );
}
