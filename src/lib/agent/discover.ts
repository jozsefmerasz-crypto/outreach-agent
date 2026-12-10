import { desc, eq, gte } from "drizzle-orm";
import { z } from "zod";
import { db, developers, projects } from "@/lib/db";
import { research, extract } from "@/lib/claude";
import { getSettings } from "@/lib/settings";
import { withRun, dedupeKey, today } from "./runs";

const ProjectList = z.object({
  projects: z.array(z.object({
    name: z.string().describe("Project name as announced"),
    developer: z.string().describe("Developer company name"),
    developerDomain: z.string().nullable().describe("Developer's website domain, e.g. emaar.com, or null if unknown"),
    city: z.string().nullable(),
    country: z.string().nullable(),
    region: z.string().nullable().describe("Middle East, United States, Europe, etc."),
    projectType: z.enum(["residential", "commercial", "mixed-use", "hospitality", "other"]),
    announcedOn: z.string().nullable().describe("YYYY-MM-DD of the announcement, or null"),
    summary: z.string().describe("Two or three sentences: what it is, scale, launch stage"),
    sourceUrl: z.string().describe("URL of the best source article or press release"),
    sourceTitle: z.string().nullable(),
    recommendedBrand: z.enum(["arqsix", "dotperspective"]),
    fitReason: z.string().describe("One sentence on why this project needs visualization now"),
    relevance: z.number().int().min(1).max(10).describe("10 = large, newly launched, marketing still ahead"),
  })),
});

export async function discoverProjects() {
  return withRun("discover", async () => {
    const s = await getSettings();
    const watch = await db.select().from(developers).where(eq(developers.active, true));
    const since = new Date(Date.now() - 90 * 864e5);
    const known = await db.select({ name: projects.name, developer: projects.developer })
      .from(projects).where(gte(projects.createdAt, since)).orderBy(desc(projects.createdAt)).limit(300);

    const brandText = Object.values(s.brands).map((b) => `- ${b.key} (${b.name}): ${b.pitch}`).join("\n");

    const report = await research({
      effort: "medium",
      maxSearches: 20,
      system:
        "You are the research agent of a visualization studio's business development team. You find newly announced real estate developments whose developer will soon need marketing visuals (renderings, films, interactive sales tools). You only report projects you found in a real source during this session, with the source URL. You never invent projects, dates or URLs.",
      prompt: `Today is ${today()}.

Find new residential and commercial real estate developments announced, launched, unveiled or put on sale in the last ${s.lookbackDays} days by large developers.

Scope:
1. Any large developer in these regions: ${s.regions.join("; ")}.
2. These developers anywhere in the world, always: ${watch.map((d) => d.name).join(", ") || "(none)"}.

Good signals: project launches, sales launches, masterplan unveilings, groundbreakings of projects not yet marketed, newly appointed architects on named projects. Skip completed handovers, financial results, and small single-villa projects.

Already known, do not report again: ${known.map((k) => `${k.name} (${k.developer})`).join("; ") || "(none)"}.

Search developer newsrooms and trade and business press (for example Zawya, Gulf News, The National, Arabian Business, Construction Week, Khaleej Times, Arab News, The Real Deal, Bisnow, Commercial Observer, ArchDaily, Dezeen). Aim for up to ${s.maxProjectsPerRun} distinct projects, best first.

Our two studios, for deciding fit:
${brandText}

For each project report: name, developer and its website domain, city, country, type, announcement date, a short summary, the source URL, which studio fits best and why, and a 1-10 relevance score.`,
    });

    const { projects: found } = await extract({
      schema: ProjectList,
      system: "Extract the projects from the research report exactly as reported. Do not add projects that are not in the report. Drop any project without a source URL.",
      prompt: report,
    });

    let inserted = 0;
    const names: string[] = [];
    for (const p of found.slice(0, s.maxProjectsPerRun)) {
      if (!p.sourceUrl?.startsWith("http")) continue;
      const rows = await db.insert(projects).values({
        dedupeKey: dedupeKey(p.developer, p.name),
        name: p.name,
        developer: p.developer,
        developerDomain: p.developerDomain?.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "") || null,
        city: p.city, country: p.country, region: p.region, projectType: p.projectType,
        announcedOn: p.announcedOn, summary: p.summary, sourceUrl: p.sourceUrl, sourceTitle: p.sourceTitle,
        recommendedBrand: p.recommendedBrand, fitReason: p.fitReason, relevance: p.relevance,
      }).onConflictDoNothing().returning({ id: projects.id });
      if (rows.length) { inserted++; names.push(`${p.name} (${p.developer})`); }
    }
    return {
      summary: `Found ${found.length} projects, ${inserted} new${names.length ? ": " + names.join(", ") : ""}`,
      detail: { found: found.length, inserted, names },
      inserted,
    };
  });
}
