import {
  LayoutDashboard,
  BookOpen,
  Sparkles,
  FolderArchive,
  GraduationCap,
  TrendingUp,
  Settings,
} from "lucide-react";
import type { NavItem } from "@/types/navigation";

export const mainNavigationItems: NavItem[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    href: "/",
    icon: LayoutDashboard,
  },
  {
    id: "courses",
    label: "My Courses",
    href: "/courses",
    icon: BookOpen,
    badge: "4",
    badgeVariant: "neutral",
  },
  {
    id: "tutor",
    label: "AI Tutor",
    href: "/tutor",
    icon: Sparkles,
    badge: "Docling RAG",
    badgeVariant: "primary",
  },
  {
    id: "library",
    label: "Study Library",
    href: "/library",
    icon: FolderArchive,
    badge: "32",
    badgeVariant: "neutral",
  },
  {
    id: "exams",
    label: "Exams & Quizzes",
    href: "/exams",
    icon: GraduationCap,
    badge: "3d",
    badgeVariant: "warning",
  },
  {
    id: "progress",
    label: "Progress",
    href: "/progress",
    icon: TrendingUp,
  },
  {
    id: "settings",
    label: "Settings",
    href: "/settings",
    icon: Settings,
  },
];
