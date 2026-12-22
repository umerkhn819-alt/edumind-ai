import {
  LayoutDashboard,
  BookOpen,
  Sparkles,
  FolderArchive,
  GraduationCap,
  CalendarDays,
  Layers,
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
  },
  {
    id: "tutor",
    label: "Study Assistant",
    href: "/tutor",
    icon: Sparkles,
  },
  {
    id: "library",
    label: "Study Library",
    href: "/library",
    icon: FolderArchive,
  },
  {
    id: "exams",
    label: "Exams & Quizzes",
    href: "/exams",
    icon: GraduationCap,
  },
  {
    id: "flashcards",
    label: "Flashcards",
    href: "/flashcards",
    icon: Layers,
  },
  {
    id: "planner",
    label: "Study Planner",
    href: "/planner",
    icon: CalendarDays,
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
