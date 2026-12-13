import { createFileRoute } from "@tanstack/react-router";
import { FormSettingsPage, moduleHead } from "@/components/crm/module-pages";

export const Route = createFileRoute("/_crm/form-settings")({
  head: () => moduleHead("Form Settings", "Configure website form fields."),
  component: FormSettingsPage,
});
