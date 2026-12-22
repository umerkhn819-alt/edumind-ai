import { CourseCover } from "./course-cover";
import Link from "next/link";
import {
  FileText,
  Users,
  Pencil,
  Trash2,
  ArrowRight,
} from "lucide-react";
import type { ApiCourse } from "@/types/api";
import { Badge } from "@/components/ui/badge";

interface ApiCourseCardProps {
  course: ApiCourse;
  showActions?: boolean;
  onEdit?: (course: ApiCourse) => void;
  onDelete?: (course: ApiCourse) => void;
}

export function ApiCourseCard({
  course,
  showActions = false,
  onEdit,
  onDelete,
}: ApiCourseCardProps) {
  return (
    <div
      className="course-volume group flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs transition-all hover:shadow-sm hover:border-indigo-300"
    >
      <div>
        <CourseCover id={course.id} code={course.code} />
        <div className="flex items-start justify-between gap-2 mb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {course.is_owner ? (
              <Badge variant="neutral" size="sm">
                Owner
              </Badge>
            ) : (
              course.is_enrolled && (
                <Badge variant="success" size="sm">
                  Enrolled
                </Badge>
              )
            )}
          </div>

          {showActions && course.is_owner && (
            <div className="flex items-center gap-1">
              {onEdit && (
                <button
                  type="button"
                  onClick={() => onEdit(course)}
                  aria-label={`Edit ${course.code}`}
                  title={`Edit ${course.code}`}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-indigo-600 transition-colors cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  onClick={() => onDelete(course)}
                  aria-label={`Delete ${course.code}`}
                  title={`Delete ${course.code}`}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        <h4 className="text-base font-semibold text-slate-900 group-hover:text-indigo-600 transition-colors line-clamp-2">
          {course.title}
        </h4>

        <p className="text-xs text-slate-500 mt-1.5 line-clamp-2 min-h-[2.25rem]">
          {course.description || "No course description added yet."}
        </p>
      </div>

      <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1 font-medium">
            <FileText className="h-3.5 w-3.5 text-slate-400" />
            <span>
              {course.document_count}{" "}
              {course.document_count === 1 ? "doc" : "docs"}
            </span>
          </span>
          <span className="inline-flex items-center gap-1 font-medium">
            <Users className="h-3.5 w-3.5 text-slate-400" />
            <span>{course.enrollment_count}</span>
          </span>
        </div>

        {!showActions ? (
          <Link
            href="/courses"
            className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:text-indigo-700"
          >
            Manage
            <ArrowRight className="h-3 w-3" />
          </Link>
        ) : (
          <Link href={`/library?course_id=${encodeURIComponent(course.id)}`} className="inline-flex items-center gap-1 font-semibold text-indigo-700">
            Materials <ArrowRight size={14} />
          </Link>
        )}
      </div>
    </div>
  );
}
