import type { PlanContent } from "@fitbud/contracts";
import { apiClient } from "../../lib/api";

export type CurrentPlan = {
  content: PlanContent | null;
  draft: { planId: string; versionId: string; recordVersion: number; title: string } | null;
};

/**
 * What using a template would build on (D-WEB-9): the open draft, otherwise the
 * effective published version, otherwise nothing. Same choice as the API.
 */
export async function loadCurrentPlan(relationshipId: string): Promise<CurrentPlan> {
  const page = await apiClient.listPlans(relationshipId, {
    versionStatus: "draft",
    limit: 20,
  });
  const found = page.items
    .flatMap((row) =>
      row.versions
        .filter((version) => version.status === "draft")
        .map((version) => ({ plan: row.plan, version })),
    )
    .sort((a, b) => (b.version.updatedAt ?? "").localeCompare(a.version.updatedAt ?? ""))[0];
  if (found) {
    const version = await apiClient.getPlanVersion(found.plan.id, found.version.id);
    return {
      content: version.content,
      draft: {
        planId: found.plan.id,
        versionId: found.version.id,
        recordVersion: version.recordVersion,
        title: found.plan.title,
      },
    };
  }
  const workspace = await apiClient.getClientWorkspace(relationshipId);
  return { content: workspace.plan.version?.content ?? null, draft: null };
}
