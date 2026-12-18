import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it("matches every CRM sidebar destination", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    const paths = [
      "/dashboard",
      "/destinations",
      "/packages",
      "/departure-cities",
      "/media",
      "/form-settings",
      "/enquiries",
      "/reviews",
      "/sales",
      "/payments",
      "/confirmed-clients",
      "/website-visitors",
      "/reports",
      "/settings",
    ];

    for (const path of paths) {
      expect(router.matchRoutes(path).at(-1)?.routeId).not.toBe(rootRouteId);
    }
  });

  it("no longer matches the removed Experiences and Website Content modules", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    for (const path of ["/experiences", "/website-content", "/website-content/home"]) {
      const matches = router.matchRoutes(path);
      expect(matches.at(-1)?.routeId ?? rootRouteId).toBe(rootRouteId);
    }
  });
});
