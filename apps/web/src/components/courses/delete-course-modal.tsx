"use client";

import { useState } from "react";
import { AlertCircle, AlertTriangle, Loader2, X } from "lucide-react";
import { ApiClientError, coursesApi } from "@/lib/api-client";
import type { ApiCourse } from "@/types/api";
import { Button } from "@/components/ui/button";

interface DeleteCourseModalProps {
  course: ApiCourse | null;
  onClose: () => void;
  onDeleted: (courseId: string) => void;
}

export function DeleteCourseModal({
  course,
  onClose,
  onDeleted,
}: DeleteCourseModalProps) {
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  if (!course) {
    return null;
  }

  const handleDelete = async () => {
    setErrorMessage(null);
    setIsDeleting(true);
    try {
      await coursesApi.delete(course.id);
      onDeleted(course.id);
      onClose();
    } catch (error) {
      if (error instanceof ApiClientError) {
        setErrorMessage(error.detail);
      } else {
        setErrorMessage("Unable to delete course. Please try again.");
      }
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-course-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-rose-50 text-rose-600 shrink-0">
            <AlertTriangle className="h-5 w-5" />
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isDeleting}
            aria-label="Close modal"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div>
          <h3
            id="delete-course-modal-title"
            className="text-lg font-semibold text-slate-900"
          >
            Delete {course.code}?
          </h3>
          <p className="text-sm text-slate-500 mt-1 leading-relaxed">
            Are you sure you want to permanently delete{" "}
            <strong className="text-slate-800">{course.title}</strong>? This
            action cannot be undone.
          </p>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
          >
            <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={onClose}
            disabled={isDeleting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="danger"
            size="md"
            onClick={handleDelete}
            disabled={isDeleting}
            icon={
              isDeleting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : undefined
            }
          >
            {isDeleting ? "Deleting..." : "Delete Course"}
          </Button>
        </div>
      </div>
    </div>
  );
}
