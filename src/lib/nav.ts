import {
  LayoutDashboard,
  Beer,
  ClipboardList,
  Boxes,
  Package,
  PackageCheck,
  ArrowLeftRight,
  FlaskConical,
  Users,
  UserRoundPlus,
  ShoppingCart,
  Landmark,
  Settings,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
};

export const navGroups: { label: string; items: NavItem[] }[] = [
  {
    label: "Workspace",
    items: [{ href: "/", label: "Dashboard", icon: LayoutDashboard }],
  },
  {
    label: "Production",
    items: [
      { href: "/batches", label: "Batches", icon: FlaskConical },
      { href: "/packaging", label: "Packaging", icon: PackageCheck },
      { href: "/recipes", label: "Recipes", icon: ClipboardList },
      { href: "/products", label: "Products", icon: Beer },
      { href: "/inventory", label: "Inventory", icon: Boxes },
      { href: "/stock-movements", label: "Stock Movements", icon: ArrowLeftRight },
      { href: "/containers", label: "Containers", icon: Package },
    ],
  },
  {
    label: "Sales",
    items: [
      { href: "/orders", label: "Orders", icon: ShoppingCart },
      { href: "/customers", label: "Customers", icon: Users },
      { href: "/leads", label: "Leads", icon: UserRoundPlus },
    ],
  },
  {
    label: "Administration",
    items: [
      { href: "/duty", label: "Duty", icon: Landmark },
      { href: "/users", label: "Users", icon: Users },
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
];
