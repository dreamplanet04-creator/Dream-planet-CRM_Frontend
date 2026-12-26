import { createFileRoute } from "@tanstack/react-router";
import { GeneralSettingsPage } from "@/components/crm/general-settings";

export const Route = createFileRoute("/_crm/settings")({
  head: () => ({ meta: [{ title: "General Settings — Dream Planet CRM" }] }),
  component: GeneralSettingsPage,
});
