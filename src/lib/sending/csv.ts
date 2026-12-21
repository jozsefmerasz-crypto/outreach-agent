/**
 * Parses pasted CSV with a header row. Known columns: email, firstName, lastName, company, timezone, sourceUrl.
 * Every other column becomes a template variable ({{columnName}}).
 */
export type ParsedLead = {
  email: string; firstName: string | null; lastName: string | null; company: string | null;
  timezone: string | null; sourceUrl: string | null; linkedinUrl: string | null; variables: Record<string, string>;
  /** true when an emailStatus column says valid/deliverable (already verified elsewhere). */
  verified: boolean;
  /** Raw emailStatus column value, if any (e.g. Lemlist: deliverable | risky | undeliverable). */
  emailStatus: string | null;
};

function splitLine(line: string, sep: string) {
  const out: string[] = [];
  let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { out.push(cur); cur = ""; } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

const KNOWN: Record<string, keyof Omit<ParsedLead, "variables" | "verified" | "emailStatus">> = {
  linkedinurl: "linkedinUrl", linkedin_url: "linkedinUrl", linkedin: "linkedinUrl",
  email: "email", firstname: "firstName", first_name: "firstName", lastname: "lastName", last_name: "lastName",
  company: "company", companyname: "company", timezone: "timezone", sourceurl: "sourceUrl", source_url: "sourceUrl",
};

export function parseLeadCsv(text: string) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return { leads: [], errors: ["No rows"] };
  const sep = (lines[0].match(/;/g)?.length ?? 0) > (lines[0].match(/,/g)?.length ?? 0) ? ";" : lines[0].includes("\t") ? "\t" : ",";
  const head = splitLine(lines[0], sep);
  const errors: string[] = [];
  const leads: ParsedLead[] = [];
  const seen = new Set<string>();
  if (!head.some((h) => h.toLowerCase() === "email")) return { leads, errors: ["The header row needs an email column"] };
  lines.slice(1).forEach((line, i) => {
    const cells = splitLine(line, sep);
    const lead: ParsedLead = { email: "", firstName: null, lastName: null, company: null, timezone: null, sourceUrl: null, linkedinUrl: null, variables: {}, verified: false, emailStatus: null };
    head.forEach((h, j) => {
      const v = cells[j] ?? "";
      if (["emailstatus", "email_status"].includes(h.toLowerCase())) { lead.emailStatus = v.toLowerCase() || null; lead.verified = ["valid", "deliverable"].includes(v.toLowerCase()); return; }
      const k = KNOWN[h.toLowerCase()];
      if (k) (lead[k] as string | null) = v || null;
      else if (h && v) lead.variables[h] = v;
    });
    lead.email = (lead.email ?? "").toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(lead.email)) { errors.push(`row ${i + 2}: bad email`); return; }
    if (seen.has(lead.email)) return;
    seen.add(lead.email);
    leads.push(lead);
  });
  return { leads, errors };
}
