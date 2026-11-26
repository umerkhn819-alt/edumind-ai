import React from "react";
import type { LucideIcon } from "lucide-react";

export interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  badgeText?: string;
  action?: React.ReactNode;
  infoNote?: string;
  className?: string;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  badgeText,
  action,
  infoNote,
  className = "",
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center p-8 md:p-12 rounded-xl border border-dashed border-slate-200 bg-white/70 ${className}`}
    >
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 mb-4 ring-8 ring-indigo-50/50">
        <Icon className="h-7 w-7" strokeWidth={1.75} />
      </div>

      {badgeText && (
        <span className="mb-2 inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
          {badgeText}
        </span>
      )}

      <h3 className="text-base md:text-lg font-semibold text-slate-900 mb-1.5">
        {title}
      </h3>

      <p className="max-w-md text-sm text-slate-500 leading-relaxed mb-5">
        {description}
      </p>

      {action && <div className="mb-4">{action}</div>}

      {infoNote && (
        <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3.5 py-2 text-xs text-slate-500 max-w-sm">
          {infoNote}
        </div>
      )}
    </div>
  );
}
