import { createFileRoute } from "@tanstack/react-router";
import { WebsiteContentPage, moduleHead } from "@/components/crm/module-pages";

export const Route = createFileRoute("/_crm/website-content/$page")({
  head: () => moduleHead("Website Content", "Edit fixed website content sections."),
  component: WebsiteContentPage,
});
