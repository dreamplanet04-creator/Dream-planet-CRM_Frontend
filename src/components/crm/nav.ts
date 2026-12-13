import {
  Building2,
  FileText,
  Images,
  Inbox,
  LayoutDashboard,
  Map,
  Package,
  PlaneTakeoff,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Star,
  BadgeIndianRupee,
  ClipboardCheck,
  CreditCard,
  BarChart3,
  Users,
} from "lucide-react";

export const navGroups = [
  { label: "Overview", items: [{ title: "Dashboard", to: "/dashboard", icon: LayoutDashboard }] },
  {
    label: "Travel Management",
    items: [
      { title: "Destinations", to: "/destinations", icon: Map },
      { title: "Packages", to: "/packages", icon: Package },
      { title: "Departure Cities", to: "/departure-cities", icon: PlaneTakeoff },
      { title: "Experiences", to: "/experiences", icon: Sparkles },
    ],
  },
  {
    label: "Website Management",
    items: [
      { title: "Website Content", to: "/website-content", icon: FileText },
      { title: "Media Library", to: "/media", icon: Images },
      { title: "Form Settings", to: "/form-settings", icon: SlidersHorizontal },
    ],
  },
  {
    label: "Customer Management",
    items: [
      { title: "Enquiries", to: "/enquiries", icon: Inbox },
      { title: "Reviews", to: "/reviews", icon: Star },
    ],
  },
  {
    label: "Sales Management",
    items: [
      { title: "Sales", to: "/sales", icon: BadgeIndianRupee },
      { title: "Payments", to: "/payments", icon: CreditCard },
      { title: "Confirmed Clients", to: "/confirmed-clients", icon: ClipboardCheck },
    ],
  },
  {
    label: "Analytics",
    items: [
      { title: "Website Visitors & Users", to: "/website-visitors", icon: Users },
      { title: "Reports", to: "/reports", icon: BarChart3 },
    ],
  },
  { label: "Configuration", items: [{ title: "General Settings", to: "/settings", icon: Settings }] },
] as const;

export const brandIcon = Building2;
