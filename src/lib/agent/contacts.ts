import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, projects, contacts, type Project } from "@/lib/db";
import { research, extract } from "@/lib/claude";
import { getSettings } from "@/lib/settings";
import { withRun, today } from "./runs";

const PeopleList = z.object({
  developerDomain: z.string().nullable().describe("The developer's main website domain"),
  people: z.array(z.object({
    fullName: z.string(),
    firstName: z.string(),
    lastName: z.string(),
    title: z.string().describe("Current job title"),
    role: z.enum(["marketing", "design", "other"]),
    company: z.string(),
    companyDomain: z.string().nullable(),
    linkedinUrl: z.string().nullable().describe("linkedin.com/in/... profile URL if found, else null"),
    sourceUrl: z.string().nullable().describe("Where the name and title were found"),
    confidence: z.enum(["high", "medium", "low"]).describe("high = recent source confirms the person holds this role now"),
  })),
});

export async function findContacts(projectId: number) {
  const project = await db.query.projects.findFirst({ where: eq(projects.id, projectId) });
  if (!project) throw new Error(`Project ${projectId} not found`);
  await db.update(projects).set({ status: "researching", error: null, updatedAt: new Date() }).where(eq(projects.id, projectId));

  try {
    return await withRun("contacts", async () => {
      const s = await getSettings();
      const report = await research({
        effort: "medium",
        maxSearches: 12,
        system:
          "You research decision makers at real estate developers for B2B outreach. Report only real people you found in sources during this session, with the URL where you found them. Never guess names or LinkedIn URLs. Prefer people who hold the role today.",
        prompt: projectBrief(project) + `

Today is ${today()}. Find up to ${s.maxContactsPerProject} people responsible for marketing or design of this project at ${project.developer}. Target roles, in order of preference:
${s.targetRoles.map((r) => "- " + r).join("\n")}

If the project has its own marketing or design lead, or a subsidiary runs it, prefer those people. Search LinkedIn profiles (site:linkedin.com/in), the developer's leadership pages, press releases and news quotes.
For each person give: full name, current title, company, company domain, LinkedIn profile URL if you found one, the source URL, and how confident you are they hold the role now. Also give the developer's main website domain.`,
      });

      const result = await extract({
        schema: PeopleList,
        system: "Extract the people from the research report exactly as reported. Do not add anyone who is not in the report. Use null for anything the report does not state.",
        prompt: report,
      });

      const domain = project.developerDomain || clean(result.developerDomain);
      if (domain && !project.developerDomain) {
        await db.update(projects).set({ developerDomain: domain }).where(eq(projects.id, projectId));
      }

      const people = result.people.filter((p) => p.confidence !== "low").slice(0, s.maxContactsPerProject);
      for (const p of people) {
        await db.insert(contacts).values({
          projectId,
          fullName: p.fullName, firstName: p.firstName, lastName: p.lastName,
          title: p.title, role: p.role, company: p.company,
          companyDomain: clean(p.companyDomain) || domain,
          linkedinUrl: p.linkedinUrl?.includes("linkedin.com/in/") ? p.linkedinUrl : null,
          sourceUrl: p.sourceUrl, confidence: p.confidence,
        });
      }
      await db.update(projects).set({ status: people.length ? "contacts_found" : "no_contacts", updatedAt: new Date() }).where(eq(projects.id, projectId));
      return {
        summary: `${project.name}: ${people.length} contact${people.length === 1 ? "" : "s"}${people.length ? " (" + people.map((p) => `${p.fullName}, ${p.title}`).join("; ") + ")" : ""}`,
        detail: { projectId, people },
      };
    });
  } catch (e) {
    await db.update(projects).set({ status: "error", error: e instanceof Error ? e.message.slice(0, 500) : String(e), updatedAt: new Date() }).where(eq(projects.id, projectId));
    throw e;
  }
}

function clean(d?: string | null) {
  return d ? d.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "").toLowerCase() || null : null;
}

export function projectBrief(p: Project) {
  return `Project: ${p.name}
Developer: ${p.developer}${p.developerDomain ? ` (${p.developerDomain})` : ""}
Location: ${[p.city, p.country].filter(Boolean).join(", ") || "unknown"}
Type: ${p.projectType ?? "unknown"}
Announced: ${p.announcedOn ?? "unknown"}
Summary: ${p.summary ?? ""}
Source: ${p.sourceUrl ?? ""}`;
}
