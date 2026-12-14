import type { LucideIcon } from "lucide-react";
import type { BadgeVariant } from "@/components/ui/badge";

export type NavItemId =
  | "dashboard"
  | "courses"
  | "tutor"
  | "library"
  | "exams"
  | "flashcards"
  | "planner"
  | "progress"
  | "settings";

export interface NavItem {
  id: NavItemId;
  label: string;
  href: string;
  icon: LucideIcon;
  badge?: string;
  badgeVariant?: BadgeVariant;
}

export interface UserProfile {
  name: string;
  email: string;
  major: string;
  institution: string;
  term: string;
  avatarUrl?: string;
}
