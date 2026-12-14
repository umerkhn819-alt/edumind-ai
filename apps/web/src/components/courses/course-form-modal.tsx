"use client";

import { useState } from "react";
import { AlertCircle, BookPlus, Loader2, Pencil, X } from "lucide-react";
import { ApiClientError, coursesApi } from "@/lib/api-client";
import type { ApiCourse } from "@/types/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface CourseFormModalProps {
  isOpen: boolean;
  mode: "create" | "edit";
  initialCourse?: ApiCourse | null;
  onClose: () => void;
  onSuccess: (course: ApiCourse) => void;
}

export function CourseFormModal({
  isOpen,
  mode,
  initialCourse,
  onClose,
  onSuccess,
}: CourseFormModalProps) {
  if (!isOpen) {
    return null;
  }

  const modalKey =
    mode === "edit" && initialCourse ? `edit-${initialCourse.id}` : "create";

  return (
    <CourseFormModalContent
      key={modalKey}
      mode={mode}
      initialCourse={initialCourse}
      onClose={onClose}
      onSuccess={onSuccess}
    />
  );
}

function CourseFormModalContent({
  mode,
  initialCourse,
  onClose,
  onSuccess,
}: Omit<CourseFormModalProps, "isOpen">) {
  const [code, setCode] = useState(
    mode === "edit" && initialCourse ? initialCourse.code : ""
  );
  const [title, setTitle] = useState(
    mode === "edit" && initialCourse ? initialCourse.title : ""
  );
  const [description, setDescription] = useState(
    mode === "edit" && initialCourse ? initialCourse.description || "" : ""
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanedCode = code.trim().replace(/\s+/g, " ");
    const cleanedTitle = title.trim().replace(/\s+/g, " ");
    const cleanedDescription = description.trim();

    if (cleanedCode.length < 2) {
      setErrorMessage("Course code must be at least 2 characters.");
      return;
    }
    if (cleanedCode.length > 50) {
      setErrorMessage("Course code cannot exceed 50 characters.");
      return;
    }
    if (cleanedTitle.length < 2) {
      setErrorMessage("Course title must be at least 2 characters.");
      return;
    }
    if (cleanedTitle.length > 255) {
      setErrorMessage("Course title cannot exceed 255 characters.");
      return;
    }

    setIsSubmitting(true);
    try {
      let saved: ApiCourse;
      if (mode === "edit" && initialCourse) {
        saved = await coursesApi.update(initialCourse.id, {
          code: cleanedCode,
          title: cleanedTitle,
          description: cleanedDescription || null,
        });
      } else {
        saved = await coursesApi.create({
          code: cleanedCode,
          title: cleanedTitle,
          description: cleanedDescription || null,
        });
      }
      onSuccess(saved);
      onClose();
    } catch (error) {
      if (error instanceof ApiClientError) {
        setErrorMessage(error.detail);
      } else {
        setErrorMessage("Unable to save course. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="course-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              {mode === "edit" ? (
                <Pencil className="h-5 w-5" />
              ) : (
                <BookPlus className="h-5 w-5" />
              )}
            </div>
            <div>
              <h3
                id="course-modal-title"
                className="text-lg font-semibold text-slate-900"
              >
                {mode === "edit" ? "Edit Course" : "Create New Course"}
              </h3>
              <p className="text-xs text-slate-500">
                {mode === "edit"
                  ? "Update your course code, title, or syllabus summary."
                  : "Add a course to your academic workspace. You will be enrolled automatically."}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close modal"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
            >
              <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="course-code-input"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Course Code
            </label>
            <Input
              id="course-code-input"
              type="text"
              required
              disabled={isSubmitting}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="e.g., CS 401 or MATH 302"
              maxLength={50}
            />
            <p className="mt-1 text-[11px] text-slate-400">
              Automatically normalized to uppercase.
            </p>
          </div>

          <div>
            <label
              htmlFor="course-title-input"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Course Title
            </label>
            <Input
              id="course-title-input"
              type="text"
              required
              disabled={isSubmitting}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Distributed Systems"
              maxLength={255}
            />
          </div>

          <div>
            <label
              htmlFor="course-description-input"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Description{" "}
              <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <textarea
              id="course-description-input"
              rows={3}
              disabled={isSubmitting}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief overview of topics, syllabus focus, or exam goals..."
              maxLength={5000}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-indigo-500 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:bg-slate-50"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              disabled={isSubmitting}
              icon={
                isSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : undefined
              }
            >
              {isSubmitting
                ? mode === "edit"
                  ? "Saving..."
                  : "Creating..."
                : mode === "edit"
                ? "Save Changes"
                : "Create Course"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
