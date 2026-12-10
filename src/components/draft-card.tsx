"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import type { Draft, Contact, Project } from "@/lib/db/schema";
import type { BrandKey } from "@/lib/settings";
import { approveDraft, saveDraft, rejectDraft, reopenDraft, draftContact } from "@/app/(app)/actions";
import { StatusBadge, Badge } from "./ui";

type BrandOpt = { key: BrandKey; name: string; signature: string; hasCampaign: boolean };

export function DraftCard({ draft, contact, project, brands }: { draft: Draft; contact: Contact; project: Project; brands: BrandOpt[] }) {
  const [subject, setSubject] = useState(draft.subject);
  const [body, setBody] = useState(draft.body);
  const [note, setNote] = useState(draft.linkedinNote ?? "");
  const [brand, setBrand] = useState<BrandKey>(draft.brand as BrandKey);
  const [instructions, setInstructions] = useState("");
  const [showRedraft, setShowRedraft] = useState(false);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const editable = draft.status === "pending" || draft.status === "push_failed";
  const b = brands.find((x) => x.key === brand);
  const data = { subject, body, linkedinNote: note, brand };
  const run = (fn: () => Promise<unknown>) => start(async () => {
    setResult(null);
    const r = await fn();
    if (r && typeof r === "object" && "message" in r) setResult(r as { ok: boolean; message: string });
  });

  return (
    <div className="grid gap-0 overflow-hidden rounded-xl border border-stone-200 bg-white lg:grid-cols-[300px_1fr]">
      <div className="border-b border-stone-200 bg-stone-50 p-5 text-sm lg:border-b-0 lg:border-r">
        <div className="text-xs uppercase tracking-wide text-stone-400">To</div>
        <div className="mt-0.5 font-semibold text-stone-900">{contact.fullName}</div>
        <div className="text-stone-600">{contact.title}</div>
        <div className="text-stone-500">{contact.company}</div>
        <div className="mt-2 space-y-1">
          {contact.email
            ? <div className="break-all">{contact.email} {contact.emailStatus && <Badge tone={contact.emailStatus === "deliverable" ? "green" : "amber"}>{contact.emailStatus}</Badge>}</div>
            : <div><Badge tone="amber">No email: LinkedIn only</Badge></div>}
          {contact.linkedinUrl && <a className="block text-sky-700 hover:underline" href={contact.linkedinUrl} target="_blank" rel="noreferrer">LinkedIn profile</a>}
          {contact.sourceUrl && <a className="block text-xs text-stone-500 hover:underline" href={contact.sourceUrl} target="_blank" rel="noreferrer">Where we found them</a>}
        </div>
        <div className="mt-4 text-xs uppercase tracking-wide text-stone-400">Project</div>
        <Link href={`/projects/${project.id}`} className="mt-0.5 block font-medium text-stone-900 hover:underline">{project.name}</Link>
        <div className="text-stone-500">{project.developer} · {[project.city, project.country].filter(Boolean).join(", ")}</div>
        {project.fitReason && <p className="mt-2 text-xs text-stone-500">{project.fitReason}</p>}
        <div className="mt-3"><StatusBadge status={draft.status} /></div>
        {draft.error && <p className="mt-2 text-xs text-red-600">{draft.error}</p>}
      </div>

      <div className="space-y-3 p-5">
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs font-medium text-stone-500">Send as</label>
          <select disabled={!editable} value={brand} onChange={(e) => setBrand(e.target.value as BrandKey)}
            className="rounded-md border border-stone-300 bg-white px-2 py-1 text-sm">
            {brands.map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}
          </select>
          {b && !b.hasCampaign && <span className="text-xs text-amber-700">No Lemlist campaign set for {b.name}. <Link className="underline" href="/settings">Settings</Link></span>}
        </div>
        <div>
          <label className="text-xs font-medium text-stone-500">Subject</label>
          <input disabled={!editable} value={subject} onChange={(e) => setSubject(e.target.value)}
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-1.5 text-sm disabled:bg-stone-50" />
        </div>
        <div>
          <label className="text-xs font-medium text-stone-500">Email</label>
          <div className="mt-1 rounded-md border border-stone-300 text-sm">
            <div className="border-b border-stone-100 px-3 py-1.5 text-stone-500">Hi {contact.firstName},</div>
            <textarea disabled={!editable} value={body} onChange={(e) => setBody(e.target.value)} rows={8}
              className="block w-full resize-y px-3 py-2 leading-relaxed focus:outline-none disabled:bg-stone-50" />
            <div className="whitespace-pre-line border-t border-stone-100 px-3 py-1.5 text-stone-500">{b?.signature}</div>
          </div>
        </div>
        <div>
          <label className="text-xs font-medium text-stone-500">LinkedIn note <span className="text-stone-400">({note.length}/300)</span></label>
          <textarea disabled={!editable} value={note} onChange={(e) => setNote(e.target.value.slice(0, 300))} rows={2}
            className="mt-1 w-full rounded-md border border-stone-300 px-3 py-1.5 text-sm disabled:bg-stone-50" />
        </div>

        {showRedraft && editable && (
          <div className="flex gap-2">
            <input value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="e.g. shorter, mention their waterfront location, offer a 3D walkthrough"
              className="flex-1 rounded-md border border-stone-300 px-3 py-1.5 text-sm" />
            <button disabled={pending} onClick={() => run(async () => { const r = await draftContact(contact.id, brand, instructions); if (r.ok) location.reload(); return r; })}
              className="rounded-md border border-stone-300 px-3 py-1.5 text-sm hover:bg-stone-50">Rewrite</button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {editable ? (
            <>
              <button disabled={pending} onClick={() => run(() => approveDraft(draft.id, data))}
                className="rounded-md bg-emerald-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60">
                {pending ? "Working…" : "Approve & add to Lemlist"}
              </button>
              <button disabled={pending} onClick={() => run(async () => { await saveDraft(draft.id, data); return { ok: true, message: "Saved" }; })}
                className="rounded-md border border-stone-300 px-3 py-1.5 text-sm hover:bg-stone-50">Save edits</button>
              <button disabled={pending} onClick={() => setShowRedraft((v) => !v)}
                className="rounded-md border border-stone-300 px-3 py-1.5 text-sm hover:bg-stone-50">Ask agent to rewrite</button>
              <button disabled={pending} onClick={() => run(() => rejectDraft(draft.id))}
                className="ml-auto rounded-md px-3 py-1.5 text-sm text-stone-500 hover:bg-stone-50 hover:text-red-700">Reject</button>
            </>
          ) : draft.status === "rejected" ? (
            <button disabled={pending} onClick={() => run(() => reopenDraft(draft.id))}
              className="rounded-md border border-stone-300 px-3 py-1.5 text-sm hover:bg-stone-50">Move back to approvals</button>
          ) : (
            <span className="text-xs text-stone-500">Added to Lemlist {draft.decidedAt ? new Date(draft.decidedAt).toLocaleString() : ""}{draft.lemlistLeadId ? ` · lead ${draft.lemlistLeadId}` : ""}</span>
          )}
          {result && <span className={`text-sm ${result.ok ? "text-emerald-700" : "text-red-600"}`}>{result.message}</span>}
        </div>
      </div>
    </div>
  );
}
