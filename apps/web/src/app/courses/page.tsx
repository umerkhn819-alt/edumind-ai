"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Search,
  Plus,
  FolderOpen,
  BookOpen,
  Loader2,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
} from "lucide-react";
import { ApiClientError, coursesApi } from "@/lib/api-client";
import type { ApiCourse } from "@/types/api";
import { ApiCourseCard } from "@/components/courses/api-course-card";
import { CourseFormModal } from "@/components/courses/course-form-modal";
import { DeleteCourseModal } from "@/components/courses/delete-course-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge } from "@/components/ui/badge";

type CourseFilterTab = "all" | "owned" | "enrolled";

export default function CoursesPage() {
  const [courses, setCourses] = useState<ApiCourse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<CourseFilterTab>("all");

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<"create" | "edit">("create");
  const [editingCourse, setEditingCourse] = useState<ApiCourse | null>(null);
  const [deletingCourse, setDeletingCourse] = useState<ApiCourse | null>(null);

  const fetchCourses = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const data = await coursesApi.list();
      setCourses(data);
    } catch (error) {
      if (error instanceof ApiClientError) {
        setLoadError(error.detail);
      } else {
        setLoadError("Unable to load your courses. Please check your connection.");
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    coursesApi
      .list()
      .then((data) => {
        if (active) {
          setCourses(data);
          setLoadError(null);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          if (error instanceof ApiClientError) {
            setLoadError(error.detail);
          } else {
            setLoadError(
              "Unable to load your courses. Please check your connection."
            );
          }
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredCourses = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return courses.filter((course) => {
      const matchesQuery =
        !query ||
        course.code.toLowerCase().includes(query) ||
        course.title.toLowerCase().includes(query) ||
        (course.description?.toLowerCase().includes(query) ?? false);

      const matchesTab =
        activeTab === "all" ||
        (activeTab === "owned" && course.is_owner) ||
        (activeTab === "enrolled" && course.is_enrolled);

      return matchesQuery && matchesTab;
    });
  }, [courses, searchQuery, activeTab]);

  const handleOpenCreate = () => {
    setFormMode("create");
    setEditingCourse(null);
    setIsFormOpen(true);
  };

  const handleOpenEdit = (course: ApiCourse) => {
    setFormMode("edit");
    setEditingCourse(course);
    setIsFormOpen(true);
  };

  const handleCourseSaved = (savedCourse: ApiCourse) => {
    setCourses((prev) => {
      const exists = prev.some((c) => c.id === savedCourse.id);
      if (exists) {
        return prev.map((c) => (c.id === savedCourse.id ? savedCourse : c));
      }
      return [savedCourse, ...prev];
    });
    setStatusMessage(
      formMode === "edit"
        ? `Updated ${savedCourse.code}: ${savedCourse.title}.`
        : `Created ${savedCourse.code}: ${savedCourse.title}.`
    );
  };

  const handleCourseDeleted = (courseId: string) => {
    const removed = courses.find((c) => c.id === courseId);
    setCourses((prev) => prev.filter((c) => c.id !== courseId));
    if (removed) {
      setStatusMessage(`Deleted ${removed.code}: ${removed.title}.`);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner / Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl md:text-2xl font-bold tracking-tight text-slate-900">
              My Academic Courses
            </h1>
            <Badge variant="primary" size="sm">
              {courses.length} Active
            </Badge>
          </div>
          <p className="text-xs md:text-sm text-slate-500">
            Organize your courses, syllabi, and study workspaces.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="primary"
            size="md"
            icon={<Plus className="h-4 w-4" />}
            onClick={handleOpenCreate}
          >
            New Course
          </Button>
        </div>
      </div>

      {/* Feedback Banner */}
      {statusMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>{statusMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-emerald-700 hover:text-emerald-900 font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-white p-3 shadow-xs">
        <div className="w-full sm:max-w-md">
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter courses by code, title, or description..."
            leadingIcon={<Search className="h-4 w-4" />}
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab("all")}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                activeTab === "all"
                  ? "bg-white text-slate-900 shadow-xs font-semibold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              All Courses
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("owned")}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                activeTab === "owned"
                  ? "bg-white text-slate-900 shadow-xs font-semibold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Created by Me
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("enrolled")}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                activeTab === "enrolled"
                  ? "bg-white text-slate-900 shadow-xs font-semibold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Enrolled
            </button>
          </div>
        </div>
      </div>

      {/* Main Content States */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white py-16 text-slate-500">
          <Loader2 className="h-6 w-6 animate-spin text-indigo-600 mb-3" />
          <p className="text-sm font-medium">Loading your courses...</p>
        </div>
      ) : loadError ? (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-rose-200 bg-rose-50 p-5 text-rose-900"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold">Failed to load courses</h3>
              <p className="text-xs text-rose-700 mt-0.5">{loadError}</p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            icon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={() => void fetchCourses()}
          >
            Retry
          </Button>
        </div>
      ) : courses.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No courses yet"
          description="Create your first course to organize syllabi, lecture materials, and study plans in your EduMind AI workspace."
          action={
            <Button
              variant="primary"
              size="md"
              icon={<Plus className="h-4 w-4" />}
              onClick={handleOpenCreate}
            >
              Create Your First Course
            </Button>
          }
        />
      ) : filteredCourses.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredCourses.map((course) => (
            <ApiCourseCard
              key={course.id}
              course={course}
              showActions
              onEdit={handleOpenEdit}
              onDelete={setDeletingCourse}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={FolderOpen}
          title="No courses match your filter"
          description={
            searchQuery
              ? `We couldn't find any courses matching "${searchQuery}". Try another keyword or reset filters.`
              : "No courses found under this filter tab."
          }
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearchQuery("");
                setActiveTab("all");
              }}
            >
              Reset Filters
            </Button>
          }
        />
      )}

      {/* Create / Edit Course Modal */}
      <CourseFormModal
        isOpen={isFormOpen}
        mode={formMode}
        initialCourse={editingCourse}
        onClose={() => setIsFormOpen(false)}
        onSuccess={handleCourseSaved}
      />

      {/* Delete Confirmation Modal */}
      <DeleteCourseModal
        course={deletingCourse}
        onClose={() => setDeletingCourse(null)}
        onDeleted={handleCourseDeleted}
      />
    </div>
  );
}
