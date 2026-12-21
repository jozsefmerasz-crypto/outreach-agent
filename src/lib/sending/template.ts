/**
 * Template rendering for campaign steps.
 * - {{name}} variables, with an optional fallback: {{firstName|there}}
 * - spintax {Hi|Hello|Hey} picks one option per lead (stable for the same seed)
 * Missing variables without a fallback make rendering fail, so a lead never gets "Hi {{firstName}}".
 */
export class MissingVariableError extends Error {
  constructor(public variable: string) {
    super(`Missing variable: ${variable}`);
  }
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function render(template: string, vars: Record<string, string | null | undefined>, seed = "") {
  let i = 0;
  const spun = template.replace(/\{(?!\{)([^{}]*\|[^{}]*)\}(?!\})/g, (_, opts: string) => {
    const choices = opts.split("|");
    return choices[hash(`${seed}:${i++}`) % choices.length];
  });
  return spun.replace(/\{\{\s*([\w.]+)\s*(?:\|([^}]*))?\}\}/g, (_, name: string, fallback?: string) => {
    const v = vars[name];
    if (v != null && String(v).trim() !== "") return String(v);
    if (fallback !== undefined) return fallback;
    throw new MissingVariableError(name);
  });
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Plain-text body to simple HTML paragraphs (bodies are written as plain text). */
export function textToHtml(text: string) {
  return text.split(/\n{2,}/).map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`).join("\n");
}
