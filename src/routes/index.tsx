import { createFileRoute, redirect } from "@tanstack/react-router";

// The CRM has no public home page: / opens the dashboard, which asks for sign-in when needed.
export const Route = createFileRoute("/")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard" });
  },
});
