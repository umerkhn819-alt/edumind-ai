import type { StudyDayMetric } from "@/types/dashboard";
import type { Course } from "@/types/course";
import { ProgressBar } from "@/components/ui/progress-bar";

export function ProgressVisualizer({
  dailyMetrics,
  courses,
}: {
  dailyMetrics: StudyDayMetric[];
  courses: Course[];
}) {
  const maxHours = Math.max(...dailyMetrics.map((m) => m.hours), 4);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Weekly Hours Bar Chart */}
      <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h4 className="text-sm font-semibold text-slate-900">
              Weekly Study Hours
            </h4>
            <p className="text-xs text-slate-500">Daily actual vs 2.5h target</p>
          </div>
          <span className="text-xs font-semibold px-2 py-1 bg-emerald-50 text-emerald-700 rounded-md">
            Goal: 95% met
          </span>
        </div>

        <div className="flex items-end justify-between gap-2 h-40 pt-4 pb-2 px-1 border-b border-slate-100">
          {dailyMetrics.map((m) => {
            const heightPercent = Math.round((m.hours / maxHours) * 100);
            const metTarget = m.hours >= m.target;

            return (
              <div
                key={m.day}
                className="flex flex-col items-center flex-1 h-full justify-end group cursor-pointer"
              >
                <span className="text-[10px] font-semibold text-slate-500 mb-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  {m.hours}h
                </span>
                <div className="w-full max-w-[28px] bg-slate-100 rounded-t-md h-full flex items-end">
                  <div
                    className={`w-full rounded-t-md transition-all duration-300 ${
                      metTarget ? "bg-indigo-600 group-hover:bg-indigo-700" : "bg-indigo-300 group-hover:bg-indigo-400"
                    }`}
                    style={{ height: `${heightPercent}%` }}
                  />
                </div>
                <span className="text-xs font-medium text-slate-600 mt-2">
                  {m.day}
                </span>
              </div>
            );
          })}
        </div>

        <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-xs bg-indigo-600" />
            <span>Actual Hours</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-0.5 w-4 bg-slate-300 border-dashed" />
            <span>2.5h / day target</span>
          </div>
        </div>
      </div>

      {/* Course Mastery Distribution */}
      <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between mb-4">
            <div>
              <h4 className="text-sm font-semibold text-slate-900">
                Course Mastery Breakdown
              </h4>
              <p className="text-xs text-slate-500">Retention & concept completion</p>
            </div>
            <span className="text-xs font-medium text-slate-400">
              4 Active
            </span>
          </div>

          <div className="space-y-3.5">
            {courses.map((course) => (
              <div key={course.id} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">
                    {course.code}: {course.title.split(":")[0]}
                  </span>
                  <span className="font-semibold text-slate-900">
                    {course.progressPercent}%
                  </span>
                </div>
                <ProgressBar
                  value={course.progressPercent}
                  showPercentage={false}
                  variant={
                    course.color === "emerald"
                      ? "emerald"
                      : course.color === "sky"
                      ? "sky"
                      : course.color === "purple"
                      ? "purple"
                      : "primary"
                  }
                  size="sm"
                />
              </div>
            ))}
          </div>
        </div>

        <p className="text-[11px] text-slate-400 mt-4 border-t border-slate-100 pt-3">
          Evaluated from quiz answers, syllabus topic completion, and AI tutor diagnostic checkpoints.
        </p>
      </div>
    </div>
  );
}
