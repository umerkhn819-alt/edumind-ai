import { MessageSquare, FileText, CheckCircle2, GraduationCap } from "lucide-react";
import type { RecentActivity } from "@/types/dashboard";
import { Badge } from "@/components/ui/badge";

const activityIconMap = {
  tutor: {
    icon: MessageSquare,
    bg: "bg-indigo-50 text-indigo-600 border-indigo-100",
  },
  document: {
    icon: FileText,
    bg: "bg-sky-50 text-sky-600 border-sky-100",
  },
  quiz: {
    icon: CheckCircle2,
    bg: "bg-emerald-50 text-emerald-600 border-emerald-100",
  },
  exam: {
    icon: GraduationCap,
    bg: "bg-purple-50 text-purple-600 border-purple-100",
  },
};

export function RecentActivityList({
  activities,
}: {
  activities: RecentActivity[];
}) {
  return (
    <div className="flow-root">
      <ul className="-mb-4 divide-y divide-slate-100">
        {activities.map((activity) => {
          const config =
            activityIconMap[activity.type] || activityIconMap.tutor;
          const Icon = config.icon;

          return (
            <li key={activity.id} className="py-3.5 flex items-start gap-3.5">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${config.bg}`}
              >
                <Icon className="h-4.5 w-4.5" />
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {activity.title}
                  </p>
                  <span className="text-xs text-slate-400 whitespace-nowrap">
                    {activity.timestamp}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">
                  {activity.description}
                </p>
                <div className="mt-1.5 flex items-center gap-2">
                  <Badge variant="default" size="sm">
                    {activity.courseCode}
                  </Badge>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
