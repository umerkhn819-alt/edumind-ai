"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Menu,
  Search,
  Bell,
  Sparkles,
  Command,
} from "lucide-react";
import { currentUserProfile } from "@/data/mock-academic-data";

interface HeaderProps {
  onOpenMobileNav: () => void;
}

const pageTitles: Record<string, { title: string; subtitle: string }> = {
  "/": {
    title: "Academic Dashboard",
    subtitle: "Overview of your courses, active goals, and upcoming milestones",
  },
  "/courses": {
    title: "My Courses",
    subtitle: "Enrolled courses, syllabi, and topic mastery tracking",
  },
  "/tutor": {
    title: "AI Academic Tutor",
    subtitle: "Document-grounded reasoning, concept explanations, and practice",
  },
  "/library": {
    title: "Study Library",
    subtitle: "Uploaded course materials, lecture notes, and parsed documents",
  },
  "/exams": {
    title: "Exams & Quizzes",
    subtitle: "Practice tests, diagnostic quizzes, and examination readiness",
  },
  "/progress": {
    title: "Learning Analytics & Progress",
    subtitle: "Retention curves, study hours, and knowledge gap diagnostics",
  },
  "/settings": {
    title: "Settings & Preferences",
    subtitle: "Account settings, academic targets, and AI tutor configuration",
  },
};

export function Header({ onOpenMobileNav }: HeaderProps) {
  const pathname = usePathname();
  const currentInfo = pageTitles[pathname] || {
    title: "EduMind AI",
    subtitle: "Intelligent Learning Platform",
  };

  return (
    <header className="sticky top-0 z-20 flex h-16 w-full items-center justify-between border-b border-slate-200 bg-white/95 px-4 md:px-6 backdrop-blur-xs">
      {/* Left: Mobile trigger & Page Title */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileNav}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 md:hidden cursor-pointer"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div>
          <h2 className="text-base md:text-lg font-semibold tracking-tight text-slate-900 leading-none">
            {currentInfo.title}
          </h2>
          <p className="hidden md:block text-xs text-slate-500 mt-1 line-clamp-1">
            {currentInfo.subtitle}
          </p>
        </div>
      </div>

      {/* Right: Search, Quick AI Action, Notifications, User Profile */}
      <div className="flex items-center gap-3">
        {/* Search bar */}
        <div className="hidden lg:flex items-center relative w-64">
          <Search className="absolute left-3 h-4 w-4 text-slate-400 pointer-events-none" />
          <input
            type="text"
            readOnly
            placeholder="Search notes, topics, concepts..."
            className="w-full h-9 rounded-lg border border-slate-200 bg-slate-50/70 pl-9 pr-14 text-xs text-slate-800 placeholder:text-slate-400 transition-colors focus:outline-hidden hover:border-slate-300 cursor-pointer"
          />
          <div className="absolute right-2 flex items-center gap-0.5 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
            <Command className="h-3 w-3" />
            <span>K</span>
          </div>
        </div>

        {/* Quick AI Tutor Pill */}
        <Link
          href="/tutor"
          className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100/70 transition-colors"
        >
          <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
          <span>Quick Ask</span>
        </Link>

        {/* Notification Bell */}
        <button
          type="button"
          className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer"
          aria-label="Notifications"
          title="Upcoming Exam in 3 Days"
        >
          <Bell className="h-4 w-4" />
          <span className="absolute top-2 right-2 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-white" />
        </button>

        {/* Vertical divider */}
        <div className="h-6 w-px bg-slate-200 hidden sm:block" />

        {/* User Profile Placeholder */}
        <div className="flex items-center gap-3 pl-1">
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-linear-to-tr from-indigo-700 to-indigo-500 font-semibold text-xs text-white shadow-xs">
            AM
            <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
          </div>

          <div className="hidden xl:flex flex-col text-left">
            <span className="text-xs font-semibold text-slate-900 leading-none">
              {currentUserProfile.name}
            </span>
            <span className="text-[11px] text-slate-500 mt-1 truncate max-w-[140px]">
              {currentUserProfile.major.split("&")[0].trim()}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
