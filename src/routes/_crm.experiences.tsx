import { createFileRoute } from "@tanstack/react-router";
import { ExperiencesManager } from "@/components/crm/crud-modules";

export const Route = createFileRoute("/_crm/experiences")({
  head: () => ({ meta: [{ title: "Experiences — Dream Planet CRM" }] }),
  component: ExperiencesManager,
});
