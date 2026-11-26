import { Calendar, AlertCircle } from "lucide-react";
import type { UpcomingTask } from "@/types/dashboard";
import { Badge } from "@/components/ui/badge";

const priorityConfig = {
  high: {
    badge: "warning" as const,
    label: "High Priority",
  },
  medium: {
    badge: "info" as const,
    label: "Medium Priority",
  },
  low: {
    badge: "default" as const,
    label: "Scheduled",
  },
};

export function UpcomingTasksList({ tasks }: { tasks: UpcomingTask[] }) {
  return (
    <div className="flow-root">
      <ul className="-mb-3 divide-y divide-slate-100">
        {tasks.map((task) => {
          const priority = priorityConfig[task.priority];

          return (
            <li key={task.id} className="py-3 flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <Badge variant="default" size="sm">
                    {task.courseCode}
                  </Badge>
                  <Badge variant={priority.badge} size="sm">
                    {priority.label}
                  </Badge>
                </div>
                <h5 className="text-sm font-medium text-slate-900 truncate">
                  {task.title}
                </h5>
                <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-1">
                  <Calendar className="h-3 w-3 text-slate-400" />
                  <span>Due {task.dueDate}</span>
                </div>
              </div>

              <div className="shrink-0 text-right">
                <span
                  className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded-md ${
                    task.daysRemaining <= 3
                      ? "bg-amber-50 text-amber-700"
                      : "bg-slate-50 text-slate-600"
                  }`}
                >
                  {task.daysRemaining <= 3 && (
                    <AlertCircle className="h-3 w-3 text-amber-600" />
                  )}
                  {task.daysRemaining}d left
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
