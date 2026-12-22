"use client";

import { Brand } from "../brand";
import { Fragment } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { mainNavigationItems } from "./navigation-items";
import { Badge } from "@/components/ui/badge";

const sections: Record<string, string> = {
  dashboard: "Workspace",
  exams: "Practice & review",
  settings: "Account",
};

interface SidebarProps {
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  onCloseMobile?: () => void;
}

export function Sidebar({
  isCollapsed,
  onToggleCollapse,
  onCloseMobile,
}: SidebarProps) {
  const pathname = usePathname();

  return (
    <aside
      className={`study-nav relative flex flex-col h-full bg-white border-r border-slate-200 transition-all duration-300 ease-in-out ${isCollapsed ? "w-[72px]" : "w-64"
        }`}
    >
      {/* Brand Header */}
      <div className="flex h-16 items-center px-4 border-b border-slate-100 justify-between">
        <Link
          href="/"
          onClick={onCloseMobile}
          className="flex items-center gap-3 overflow-hidden select-none group"
        >
          <Brand compact={isCollapsed} />
        </Link>
      </div>

      {/* Navigation List */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {mainNavigationItems.map((item) => {
          const isActive =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);

          const Icon = item.icon;

          return (
            <Fragment key={item.id}>
              {!isCollapsed && sections[item.id] && (
                <p className="nav-section">{sections[item.id]}</p>
              )}
              <Link
                aria-current={isActive ? "page" : undefined}
                href={item.href}
                onClick={onCloseMobile}
                title={isCollapsed ? item.label : undefined}
                className={`group flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${isActive
                  ? "bg-indigo-50/80 text-indigo-700 font-semibold shadow-2xs"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  } ${isCollapsed ? "justify-center px-0" : ""}`}
              >
                <Icon
                  className={`h-5 w-5 shrink-0 transition-colors ${isActive
                    ? "text-indigo-600"
                    : "text-slate-400 group-hover:text-slate-600"
                    }`}
                />

                {!isCollapsed && (
                  <div className="flex flex-1 items-center justify-between min-w-0">
                    <span className="truncate">{item.label}</span>
                    {item.badge && (
                      <Badge
                        variant={item.badgeVariant || "default"}
                        size="sm"
                        className="ml-auto"
                      >
                        {item.badge}
                      </Badge>
                    )}
                  </div>
                )}
              </Link>
            </Fragment>
          );
        })}
      </nav>

      <div className="rail-foot">
        <button
          type="button"
          onClick={onToggleCollapse}
          className="hidden md:flex w-full items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer"
          aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {isCollapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <>
              <ChevronLeft className="h-4 w-4" />
              <span>Collapse Sidebar</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );
}
