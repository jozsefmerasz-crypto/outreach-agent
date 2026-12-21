import { eq } from "drizzle-orm";
import { db, settings } from "@/lib/db";

export type BrandKey = "arqsix" | "dotperspective";

export interface Brand {
  key: BrandKey;
  name: string;
  website: string;
  /** What the studio offers and why a developer's marketing team should care. Used in every draft. */
  pitch: string;
  /** Proof points the drafts may cite (past clients, project types, turnaround). */
  proof: string;
  senderName: string;
  signature: string;
  /** Lemlist campaign that approved leads go into (cam_...). */
  lemlistCampaignId: string;
  /** Own-sender campaign id (as text) for approved leads. When set, it is used instead of Lemlist. */
  ownCampaignId: string;
}

export interface AgentSettings {
  brands: Record<BrandKey, Brand>;
  /** Regions scanned for any big developer's new projects. */
  regions: string[];
  /** Roles to find at each developer. */
  targetRoles: string[];
  /** How far back discovery looks. */
  lookbackDays: number;
  /** Max new projects saved per discovery run. */
  maxProjectsPerRun: number;
  /** Max contacts researched per project. */
  maxContactsPerProject: number;
  /** Autopilot researches contacts only for projects scoring at least this (1-10). */
  minRelevanceForResearch: number;
  /** Autopilot researches contacts for at most this many projects per day (cost control). */
  maxResearchPerDay: number;
  /** Agent pauses automatic work when false (buttons still work). */
  autopilot: boolean;
  /** Where replies received by sending mailboxes are forwarded. */
  forwarding: {
    enabled: boolean;
    people: { target: string; aliases: string[] }[];
    arqsixDomain: string;
    dotperspectiveDomain: string;
    /** A mailbox whose domain contains one of these goes to the dotperspective inbox; all others to arqsix. */
    dotperspectiveDomainHints: string[];
  };
}

export const DEFAULT_SETTINGS: AgentSettings = {
  brands: {
    arqsix: {
      key: "arqsix",
      name: "ARQSIX Studio",
      website: "https://arqsix.com",
      pitch:
        "Architectural visualization studio: photorealistic exterior and interior renderings, animations and marketing visuals that help developers launch and sell off-plan projects.",
      proof: "",
      senderName: "Jozsef Merasz",
      signature: "Jozsef Merasz\nARQSIX Studio",
      lemlistCampaignId: "",
      ownCampaignId: "",
    },
    dotperspective: {
      key: "dotperspective",
      name: "dotperspective",
      website: "https://dotperspective.com",
      pitch:
        "3D visualization and immersive sales tools for real estate: CGI, walkthrough films and interactive experiences for sales galleries and launch campaigns.",
      proof: "",
      senderName: "Jozsef Merasz",
      signature: "Jozsef Merasz\ndotperspective",
      lemlistCampaignId: "",
      ownCampaignId: "",
    },
  },
  regions: ["Middle East (UAE, Saudi Arabia, Qatar, Bahrain, Oman, Egypt)", "United States"],
  targetRoles: ["Marketing Director / Head of Marketing / CMO", "Design Director / Head of Design"],
  lookbackDays: 7,
  maxProjectsPerRun: 12,
  maxContactsPerProject: 3,
  minRelevanceForResearch: 7,
  maxResearchPerDay: 5,
  autopilot: true,
  forwarding: {
    enabled: true,
    people: [
      { target: "jozsef.merasz", aliases: ["jozsef.merasz", "jozsef.m", "joseph.m", "jozsef", "joseph"] },
      { target: "remi.johnsen", aliases: ["remi.johnsen", "remi.j", "remi"] },
    ],
    arqsixDomain: "arqsix.com",
    dotperspectiveDomain: "dotperspective.com",
    dotperspectiveDomainHints: ["dotp", "dot-perspective"],
  },
};

export async function getSettings(): Promise<AgentSettings> {
  const row = await db.query.settings.findFirst({ where: eq(settings.key, "agent") });
  if (!row) return DEFAULT_SETTINGS;
  const saved = row.value as Partial<AgentSettings>;
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    forwarding: { ...DEFAULT_SETTINGS.forwarding, ...saved.forwarding },
    brands: {
      arqsix: { ...DEFAULT_SETTINGS.brands.arqsix, ...saved.brands?.arqsix },
      dotperspective: { ...DEFAULT_SETTINGS.brands.dotperspective, ...saved.brands?.dotperspective },
    },
  };
}

export async function saveSettings(value: AgentSettings) {
  await db
    .insert(settings)
    .values({ key: "agent", value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
}

/** Seed list for the "always watch" developers. Editable on the Watchlist page. */
export const SEED_DEVELOPERS: { name: string; website?: string; hq?: string }[] = [
  { name: "Emaar Properties", website: "emaar.com", hq: "Dubai" },
  { name: "Eagle Hills", website: "eaglehills.com", hq: "Abu Dhabi" },
  { name: "Acube Developments", hq: "Dubai" },
  { name: "Aldar Properties", website: "aldar.com", hq: "Abu Dhabi" },
  { name: "DAMAC Properties", website: "damacproperties.com", hq: "Dubai" },
  { name: "Nakheel", website: "nakheel.com", hq: "Dubai" },
  { name: "Meraas", website: "meraas.com", hq: "Dubai" },
  { name: "Sobha Realty", website: "sobharealty.com", hq: "Dubai" },
  { name: "Arada", website: "arada.com", hq: "Sharjah" },
  { name: "Ellington Properties", website: "ellingtonproperties.ae", hq: "Dubai" },
  { name: "Omniyat", website: "omniyat.com", hq: "Dubai" },
  { name: "Binghatti", website: "binghatti.com", hq: "Dubai" },
  { name: "Dar Global", website: "dar-global.com", hq: "London / Riyadh" },
  { name: "ROSHN", website: "roshn.sa", hq: "Riyadh" },
  { name: "Red Sea Global", website: "redseaglobal.com", hq: "Riyadh" },
  { name: "Diriyah Company", website: "diriyah.sa", hq: "Riyadh" },
  { name: "Qatari Diar", website: "qataridiar.com", hq: "Doha" },
  { name: "Related Companies", website: "related.com", hq: "New York" },
  { name: "Hines", website: "hines.com", hq: "Houston" },
  { name: "Tishman Speyer", website: "tishmanspeyer.com", hq: "New York" },
];
