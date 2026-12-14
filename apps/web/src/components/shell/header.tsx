"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Menu,
  Search,
  Sparkles,
  Command,
  LogOut,
  Layers,
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { mainNavigationItems } from "./navigation-items";

interface HeaderProps {
  onOpenMobileNav: () => void;
}

const pageTitles: Record<string, { title: string; subtitle: string }> = {
  "/": {
    title: "Academic Dashboard",
    subtitle: "Live overview of your courses, tasks, flashcards, and performance",
  },
  "/courses": {
    title: "My Courses",
    subtitle: "Enrolled courses, syllabi, and topic mastery tracking",
  },
  "/tutor": {
    title: "AI Academic Tutor",
    subtitle: "Document-grounded reasoning, concept explanations, and citations",
  },
  "/library": {
    title: "Study Library",
    subtitle: "Uploaded course materials, lecture notes, and extracted chunks",
  },
  "/exams": {
    title: "Exams & Quizzes",
    subtitle: "Course-grounded AI assessments, timed exams, and attempt reviews",
  },
  "/flashcards": {
    title: "Flashcards & Spaced Repetition",
    subtitle: "FSRS-scheduled memory cards generated from your course materials",
  },
  "/planner": {
    title: "Study Planner",
    subtitle: "Study plans, daily targets, and adaptive revision tasks",
  },
  "/progress": {
    title: "Learning Analytics & Progress",
    subtitle: "Live course mastery, score trends, and weak topic diagnostics",
  },
  "/settings": {
    title: "Settings & Preferences",
    subtitle: "Account profile, study targets, and AI tutor configuration",
  },
};

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 0 || !parts[0]) {
    return "ST";
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function Header({ onOpenMobileNav }: HeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [query, setQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const currentInfo = pageTitles[pathname] || {
    title: "EduMind AI",
    subtitle: "Intelligent Learning Platform",
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const matchingNavItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return mainNavigationItems.filter((item) =>
      item.label.toLowerCase().includes(q)
    );
  }, [query]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (matchingNavItems.length > 0) {
      router.push(matchingNavItems[0].href);
      setQuery("");
      setSearchFocused(false);
    }
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
      router.replace("/login");
    } finally {
      setIsLoggingOut(false);
    }
  };

  const displayName = user?.full_name || "Student";
  const displayEmail = user?.email || "";
  const initials = getInitials(displayName);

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

      {/* Right: Quick Workspace Jump, AI Action, Flashcards Link, User Profile & Logout */}
      <div className="flex items-center gap-3">
        {/* Interactive Quick Navigation Search */}
        <form onSubmit={handleSearchSubmit} className="hidden lg:flex items-center relative w-64">
          <Search className="absolute left-3 h-4 w-4 text-slate-400 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setTimeout(() => setSearchFocused(false), 150)}
            placeholder="Jump to page (e.g. Exams, Tutor)..."
            aria-label="Quick navigation search"
            className="w-full h-9 rounded-lg border border-slate-200 bg-slate-50/70 pl-9 pr-14 text-xs text-slate-800 placeholder:text-slate-400 transition-colors focus:outline-hidden focus:border-indigo-400 focus:bg-white"
          />
          <div className="absolute right-2 flex items-center gap-0.5 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-400 pointer-events-none">
            <Command className="h-3 w-3" />
            <span>K</span>
          </div>

          {searchFocused && matchingNavItems.length > 0 && (
            <div className="absolute top-10 left-0 right-0 rounded-xl border border-slate-200 bg-white shadow-lg py-1.5 z-50">
              {matchingNavItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseDown={() => {
                      router.push(item.href);
                      setQuery("");
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
                  >
                    <Icon className="h-3.5 w-3.5 text-slate-400" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </form>

        {/* Quick AI Tutor Pill */}
        <Link
          href="/tutor"
          className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100/70 transition-colors"
        >
          <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
          <span>Quick Ask</span>
        </Link>

        {/* Due Flashcards Shortcut */}
        <Link
          href="/flashcards?due_only=true"
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-indigo-600 transition-colors"
          aria-label="Review due flashcards"
          title="Review due flashcards"
        >
          <Layers className="h-4 w-4" />
        </Link>

        {/* Vertical divider */}
        <div className="h-6 w-px bg-slate-200 hidden sm:block" />

        {/* Authenticated User Profile */}
        <div className="flex items-center gap-2.5 pl-1">
          <Link
            href="/settings"
            className="flex items-center gap-2.5 group"
            title="Profile & Settings"
          >
            <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-linear-to-tr from-indigo-700 to-indigo-500 font-semibold text-xs text-white shadow-xs">
              {initials}
              <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
            </div>

            <div className="hidden xl:flex flex-col text-left">
              <span className="text-xs font-semibold text-slate-900 leading-none group-hover:text-indigo-700">
                {displayName}
              </span>
              <span className="text-[11px] text-slate-500 mt-1 truncate max-w-[160px]">
                {displayEmail}
              </span>
            </div>
          </Link>

          <button
            type="button"
            onClick={handleLogout}
            disabled={isLoggingOut}
            aria-label="Sign out"
            title="Sign out"
            className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-rose-700 hover:border-rose-200 transition-colors cursor-pointer disabled:opacity-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden md:inline">
              {isLoggingOut ? "Signing out..." : "Sign out"}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
