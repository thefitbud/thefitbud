import { View } from "react-native";
import type { PlanTemplate } from "@fitbud/contracts";
import { useAuth } from "../../auth/AuthProvider";
import { SectionFailed, SectionLoading } from "../clientStatus/SectionState";
import { useClientRead } from "../clientStatus/useClientRead";
import { PlanContentView } from "../plan/PlanContentView";

/** A template's sessions and meals, read-only, inside a sheet. */
export function TemplateContent({
  template,
}: {
  template: { id: string; recordVersion: number };
}) {
  const { api } = useAuth();
  const full = useClientRead<PlanTemplate>({
    cacheKey: `trainer:template:${template.id}:${template.recordVersion}`,
    where: "templates.preview",
    refreshKey: 0,
    read: () => api.getPlanTemplate(template.id),
  });
  if (full.data) {
    return (
      <View>
        <PlanContentView inSheet content={full.data.content} />
      </View>
    );
  }
  return full.status === "failed" ? (
    <SectionFailed text="Couldn't load this template." onRetry={full.retry} />
  ) : (
    <SectionLoading label="Template" lines={5} />
  );
}
