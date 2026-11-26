"use client";

import { useState } from "react";
import {
  Search,
  Plus,
  FolderOpen,
  Sparkles,
} from "lucide-react";
import { sampleCourses } from "@/data/mock-academic-data";
import { CourseCard } from "@/components/dashboard/course-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge } from "@/components/ui/badge";

export default function CoursesPage() {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTerm, setSelectedTerm] = useState("all");
  const [showAddModal, setShowAddModal] = useState(false);

  const filteredCourses = sampleCourses.filter((course) => {
    const matchesQuery =
      course.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
      course.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      course.instructor.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesTerm =
      selectedTerm === "all" ||
      (selectedTerm === "fall2026" && course.term.includes("Fall 2026"));

    return matchesQuery && matchesTerm;
  });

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
              {sampleCourses.length} Active
            </Badge>
          </div>
          <p className="text-xs md:text-sm text-slate-500">
            Organize syllabi, course materials, lecture notes, and review schedules.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="primary"
            size="md"
            icon={<Plus className="h-4 w-4" />}
            onClick={() => setShowAddModal(true)}
          >
            New Course
          </Button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-white p-3 shadow-xs">
        <div className="w-full sm:max-w-md">
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter courses by code, title, or instructor..."
            leadingIcon={<Search className="h-4 w-4" />}
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs">
            <button
              type="button"
              onClick={() => setSelectedTerm("all")}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                selectedTerm === "all"
                  ? "bg-white text-slate-900 shadow-xs font-semibold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              All Terms
            </button>
            <button
              type="button"
              onClick={() => setSelectedTerm("fall2026")}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                selectedTerm === "fall2026"
                  ? "bg-white text-slate-900 shadow-xs font-semibold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Fall 2026
            </button>
          </div>
        </div>
      </div>

      {/* Course Grid or Empty State */}
      {filteredCourses.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredCourses.map((course) => (
            <CourseCard key={course.id} course={course} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={FolderOpen}
          title="No courses match your filter"
          description={`We couldn't find any courses matching "${searchQuery}". Try searching for another course code or clearing the filter.`}
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearchQuery("");
                setSelectedTerm("all");
              }}
            >
              Reset Filters
            </Button>
          }
        />
      )}

      {/* Course Addition Notice Modal (Honest UX, no fake backend) */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Sparkles className="h-6 w-6" />
            </div>

            <div>
              <h3 className="text-lg font-semibold text-slate-900">
                Course Enrollment Preview
              </h3>
              <p className="text-sm text-slate-500 mt-1 leading-relaxed">
                In Milestone 1, creating a course will automatically set up vector partitions in PostgreSQL (pgvector) and ingest syllabus PDFs using Docling.
              </p>
            </div>

            <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5 text-xs text-slate-600 space-y-1.5">
              <div className="font-semibold text-slate-800">
                Upcoming Course Ingestion Pipeline:
              </div>
              <ul className="list-disc pl-4 space-y-1 text-slate-500">
                <li>FastAPI endpoint: <code className="text-indigo-600 font-mono">POST /api/v1/courses</code></li>
                <li>Alembic migrations for course and topic schemas</li>
                <li>Cloud storage bucket attachment for course documents</li>
              </ul>
            </div>

            <div className="flex justify-end pt-2">
              <Button
                variant="primary"
                size="md"
                onClick={() => setShowAddModal(false)}
              >
                Got It
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
