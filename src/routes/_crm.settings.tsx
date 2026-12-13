import { createFileRoute } from "@tanstack/react-router";
import { GeneralSettingsManager } from "@/components/crm/crud-modules";

export const Route = createFileRoute("/_crm/settings")({
  head: () => ({ meta: [{ title: "General Settings — Dream Planet CRM" }] }),
  component: GeneralSettingsManager,
});
