/**
 * Email verification before anything is sent. Only "valid" addresses are ever emailed;
 * catch-all and unknown results are "risky" and are held back.
 *
 * Provider is chosen with EMAIL_VERIFIER = millionverifier | zerobounce and EMAIL_VERIFIER_API_KEY.
 * Leads found by Lemlist's finder with status "deliverable" count as already verified.
 */
export type Check = "valid" | "risky" | "invalid";
export type CheckResult = { check: Check; detail: string };

export function mapMillionVerifier(result: string): Check {
  if (result === "ok") return "valid";
  if (result === "invalid" || result === "disposable") return "invalid";
  return "risky"; // catch_all, unknown
}

export function mapZeroBounce(status: string): Check {
  if (status === "valid") return "valid";
  if (["invalid", "spamtrap", "abuse", "do_not_mail"].includes(status)) return "invalid";
  return "risky"; // catch-all, unknown
}

export function verifierConfigured() {
  return !!process.env.EMAIL_VERIFIER && !!process.env.EMAIL_VERIFIER_API_KEY;
}

export async function verifyEmail(email: string): Promise<CheckResult> {
  const provider = process.env.EMAIL_VERIFIER;
  const key = process.env.EMAIL_VERIFIER_API_KEY;
  if (!provider || !key) throw new Error("No email verifier configured (EMAIL_VERIFIER, EMAIL_VERIFIER_API_KEY)");
  if (provider === "millionverifier") {
    const r = await fetch(`https://api.millionverifier.com/api/v3/?api=${encodeURIComponent(key)}&email=${encodeURIComponent(email)}&timeout=20`);
    const j = await r.json();
    if (!r.ok || j.error) throw new Error(`MillionVerifier: ${j.error || r.status}`);
    return { check: mapMillionVerifier(j.result), detail: `millionverifier:${j.result}${j.subresult ? `/${j.subresult}` : ""}` };
  }
  if (provider === "zerobounce") {
    const r = await fetch(`https://api.zerobounce.net/v2/validate?api_key=${encodeURIComponent(key)}&email=${encodeURIComponent(email)}`);
    const j = await r.json();
    if (!r.ok || j.error) throw new Error(`ZeroBounce: ${j.error || r.status}`);
    return { check: mapZeroBounce(j.status), detail: `zerobounce:${j.status}${j.sub_status ? `/${j.sub_status}` : ""}` };
  }
  throw new Error(`Unknown EMAIL_VERIFIER ${provider}`);
}
