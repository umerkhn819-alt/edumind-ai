import Link from "next/link";
import { FileText, Calendar, ArrowRight } from "lucide-react";
import type { Course } from "@/types/course";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Badge } from "@/components/ui/badge";

const colorAccentStyles: Record<
  string,
  { border: string; badge: "primary" | "info" | "success" | "purple"; iconBg: string }
> = {
  indigo: {
    border: "hover:border-indigo-300",
    badge: "primary",
    iconBg: "bg-indigo-50 text-indigo-600",
  },
  sky: {
    border: "hover:border-sky-300",
    badge: "info",
    iconBg: "bg-sky-50 text-sky-600",
  },
  emerald: {
    border: "hover:border-emerald-300",
    badge: "success",
    iconBg: "bg-emerald-50 text-emerald-600",
  },
  purple: {
    border: "hover:border-purple-300",
    badge: "purple",
    iconBg: "bg-purple-50 text-purple-600",
  },
};

export function CourseCard({ course }: { course: Course }) {
  const accent = colorAccentStyles[course.color] || colorAccentStyles.indigo;

  return (
    <div
      className={`group flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs transition-all hover:shadow-sm ${accent.border}`}
    >
      <div>
        <div className="flex items-start justify-between gap-3 mb-3">
          <Badge variant={accent.badge} size="md">
            {course.code}
          </Badge>
          <div className="flex items-center gap-1 text-xs text-slate-500 font-medium">
            <FileText className="h-3.5 w-3.5 text-slate-400" />
            <span>{course.documentCount} docs</span>
          </div>
        </div>

        <h4 className="text-base font-semibold text-slate-900 group-hover:text-indigo-600 transition-colors line-clamp-1">
          {course.title}
        </h4>
        <p className="text-xs text-slate-500 mt-1">{course.instructor}</p>

        {course.nextExamDate && (
          <div className="mt-3 flex items-center gap-1.5 rounded-lg bg-slate-50 border border-slate-100 px-2.5 py-1.5 text-xs text-slate-600">
            <Calendar className="h-3.5 w-3.5 text-amber-600 shrink-0" />
            <span className="truncate">
              <strong className="text-slate-800">Exam:</strong> {course.nextExamDate}
            </span>
          </div>
        )}
      </div>

      <div className="mt-5 pt-4 border-t border-slate-100">
        <ProgressBar
          value={course.progressPercent}
          label="Topic Mastery"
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

        <div className="mt-3 flex items-center justify-between">
          <span className="text-xs text-slate-500">
            {course.topics.filter((t) => t.completed).length} of{" "}
            {course.topics.length} topics mastered
          </span>
          <Link
            href="/courses"
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
          >
            Details
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </div>
    </div>
  );
}
