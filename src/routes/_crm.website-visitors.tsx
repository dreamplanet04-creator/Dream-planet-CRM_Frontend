import { createFileRoute } from "@tanstack/react-router";
import { WebsiteVisitorsPage, moduleHead } from "@/components/crm/module-pages";

export const Route = createFileRoute("/_crm/website-visitors")({
  head: () =>
    moduleHead("Website Visitors & Users", "Live visitor analytics from the public website."),
  component: WebsiteVisitorsPage,
});
