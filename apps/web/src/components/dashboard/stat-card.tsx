import { Clock, BookOpen, FileText, Target, TrendingUp } from "lucide-react";
import type { DashboardStat } from "@/types/dashboard";

const iconMap = {
  clock: Clock,
  book: BookOpen,
  fileText: FileText,
  target: Target,
};

export function StatCard({ stat }: { stat: DashboardStat }) {
  const Icon = iconMap[stat.iconName];

  return (
    <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs transition-all hover:border-slate-300 hover:shadow-sm">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-500 uppercase tracking-wider">
          {stat.label}
        </span>
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
          <Icon className="h-4.5 w-4.5" />
        </div>
      </div>

      <div className="mt-3 flex items-baseline gap-2">
        <span className="text-2xl font-bold tracking-tight text-slate-900">
          {stat.value}
        </span>
        <span className="text-xs text-slate-400 font-medium">
          {stat.subValue}
        </span>
      </div>

      <div className="mt-3 flex items-center gap-1.5 text-xs text-emerald-600 font-medium">
        <TrendingUp className="h-3.5 w-3.5" />
        <span>{stat.changeText}</span>
      </div>
    </div>
  );
}
