"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BookOpen,
  Clock,
  FileCheck2,
  History,
  Loader2,
  Play,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { assessmentsApi, coursesApi } from "@/lib/api-client";
import type {
  ApiAssessmentAttemptActive,
  ApiAssessmentAttemptDetail,
  ApiAssessmentDetail,
  ApiAssessmentSummary,
  ApiCourse,
} from "@/types/api";
import { AssessmentConfigurator } from "@/components/exams/assessment-configurator";
import { AttemptReview } from "@/components/exams/attempt-review";
import { ExamRunner } from "@/components/exams/exam-runner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

type ViewMode =
  | { type: "list" }
  | { type: "generate" }
  | { type: "history"; detail: ApiAssessmentDetail }
  | { type: "exam"; attempt: ApiAssessmentAttemptActive }
  | { type: "review"; report: ApiAssessmentAttemptDetail };

export default function ExamsPage() {
  const [courses, setCourses] = useState<ApiCourse[]>([]);
  const [assessments, setAssessments] = useState<ApiAssessmentSummary[]>([]);
  const [selectedCourseFilter, setSelectedCourseFilter] = useState<string>(() => {
    if (typeof window !== "undefined") {
      return new URLSearchParams(window.location.search).get("course_id") || "";
    }
    return "";
  });
  const [isLoading, setIsLoading] = useState(true);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<ViewMode>({ type: "list" });

  const loadData = useCallback(async (courseId?: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const [courseList, assmtRes] = await Promise.all([
        coursesApi.list(),
        assessmentsApi.list(courseId || undefined),
      ]);
      setCourses(courseList);
      setAssessments(assmtRes.items);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load assessments."
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      coursesApi.list(),
      assessmentsApi.list(selectedCourseFilter || undefined),
    ])
      .then(([courseList, assmtRes]) => {
        if (!active) return;
        setCourses(courseList);
        setAssessments(assmtRes.items);
        setError(null);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to load assessments."
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedCourseFilter]);

  const handleStartExam = async (assessmentId: string) => {
    setActionLoadingId(assessmentId);
    setError(null);
    try {
      const activeAttempt = await assessmentsApi.startOrResumeAttempt(assessmentId);
      setView({ type: "exam", attempt: activeAttempt });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start attempt.");
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleOpenHistory = async (assessmentId: string) => {
    setActionLoadingId(assessmentId);
    setError(null);
    try {
      const detail = await assessmentsApi.get(assessmentId);
      setView({ type: "history", detail });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load attempt history."
      );
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleOpenAttemptReport = async (attemptId: string) => {
    setActionLoadingId(attemptId);
    setError(null);
    try {
      const result = await assessmentsApi.getAttempt(attemptId);
      if ("responses" in result) {
        setView({ type: "review", report: result });
      } else {
        setView({ type: "exam", attempt: result });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to open attempt.");
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleDeleteAssessment = async (assessmentId: string) => {
    setActionLoadingId(assessmentId);
    setError(null);
    try {
      await assessmentsApi.delete(assessmentId);
      await loadData(selectedCourseFilter || undefined);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to delete assessment."
      );
    } finally {
      setActionLoadingId(null);
    }
  };

  if (view.type === "exam") {
    return (
      <div className="pb-10">
        <ExamRunner
          attempt={view.attempt}
          onSubmitted={(report) => {
            void loadData(selectedCourseFilter || undefined);
            setView({ type: "review", report });
          }}
          onExit={() => {
            void loadData(selectedCourseFilter || undefined);
            setView({ type: "list" });
          }}
        />
      </div>
    );
  }

  if (view.type === "review") {
    return (
      <div className="pb-10">
        <AttemptReview
          report={view.report}
          onBack={() => {
            void loadData(selectedCourseFilter || undefined);
            setView({ type: "list" });
          }}
          onRetake={(id) => void handleStartExam(id)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Exams & Quizzes
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {assessments.length} {assessments.length === 1 ? "assessment" : "assessments"} in view
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {courses.length > 0 && (
            <select
              aria-label="Filter assessments by course"
              value={selectedCourseFilter}
              onChange={(e) => {
                const cid = e.target.value;
                setSelectedCourseFilter(cid);
                void loadData(cid || undefined);
              }}
              className="h-9.5 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">All Courses</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.title}
                </option>
              ))}
            </select>
          )}
          {view.type !== "generate" && courses.length > 0 && (
            <Button
              onClick={() => setView({ type: "generate" })}
              icon={<Plus className="h-4 w-4" />}
            >
              New Assessment
            </Button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Generator View */}
      {view.type === "generate" && (
        <AssessmentConfigurator
          courses={courses}
          initialCourseId={selectedCourseFilter || undefined}
          onGenerated={(created) => {
            void loadData(selectedCourseFilter || undefined);
            setView({ type: "history", detail: created });
          }}
          onCancel={() => setView({ type: "list" })}
        />
      )}

      {/* Assessment Detail & Attempt History View */}
      {view.type === "history" && (
        <Card>
          <CardHeader className="border-b border-slate-100 flex flex-row flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 mb-1">
                {view.detail.course_code && (
                  <Badge variant="primary" size="sm">
                    {view.detail.course_code}
                  </Badge>
                )}
                <Badge variant="neutral" size="sm">
                  {view.detail.question_count} Questions
                </Badge>
                <Badge variant="info" size="sm">
                  {view.detail.difficulty}
                </Badge>
              </div>
              <CardTitle>{view.detail.title}</CardTitle>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setView({ type: "list" })}>
                All Assessments
              </Button>
              <Button
                size="sm"
                onClick={() => void handleStartExam(view.detail.id)}
                disabled={actionLoadingId === view.detail.id}
                icon={<Play className="h-3.5 w-3.5" />}
              >
                Start Attempt
              </Button>
            </div>
          </CardHeader>

          <CardContent className="p-6 space-y-5">
            <div>
              <h3 className="text-sm font-bold text-slate-900 mb-3">
                Attempt History ({view.detail.attempts.length})
              </h3>
              {view.detail.attempts.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No attempts recorded yet. Click &ldquo;Start Attempt&rdquo; to begin this assessment.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {view.detail.attempts.map((att, idx) => (
                    <div
                      key={att.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900">
                            Attempt #{view.detail.attempts.length - idx}
                          </span>
                          <Badge
                            variant={
                              att.status === "IN_PROGRESS"
                                ? "warning"
                                : att.status === "TIMED_OUT"
                                ? "info"
                                : "success"
                            }
                            size="sm"
                          >
                            {att.status === "IN_PROGRESS"
                              ? "In Progress"
                              : att.status === "TIMED_OUT"
                              ? "Timed Out"
                              : "Completed"}
                          </Badge>
                        </div>
                        <p className="text-xs text-slate-500">
                          Started {new Date(att.started_at).toLocaleString()}
                          {att.score_percent !== null &&
                            ` · Score: ${att.score_percent.toFixed(1)}%`}
                        </p>
                      </div>

                      <Button
                        size="sm"
                        variant={att.status === "IN_PROGRESS" ? "primary" : "outline"}
                        onClick={() => void handleOpenAttemptReport(att.id)}
                        disabled={actionLoadingId === att.id}
                      >
                        {att.status === "IN_PROGRESS" ? "Resume Exam" : "Review Answers"}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Assessment List */}
      {isLoading ? (
        <div className="flex items-center justify-center py-16 text-slate-500 gap-2 text-sm">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading your assessments...
        </div>
      ) : courses.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No courses in your workspace yet"
          description="Create or enroll in a course and upload study materials before generating grounded assessments."
          action={
            <Link href="/courses">
              <Button>Go to My Courses</Button>
            </Link>
          }
        />
      ) : assessments.length === 0 && view.type === "list" ? (
        <EmptyState
          icon={FileCheck2}
          title="No assessments generated yet"
          description="Create your first quiz or timed practice exam from your course materials to check your understanding."
          action={
            <Button
              onClick={() => setView({ type: "generate" })}
              icon={<Sparkles className="h-4 w-4" />}
            >
              Generate Your First Assessment
            </Button>
          }
        />
      ) : view.type === "list" ? (
        <div className="exam-papers">
          {assessments.map((assmt, number) => (
            <Card key={assmt.id} className="exam-paper">
              <span className="paper-number">No. {String(number + 1).padStart(2, "0")}</span>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  {assmt.course_code ? (
                    <Badge variant="primary" size="sm">
                      {assmt.course_code}
                    </Badge>
                  ) : (
                    <span />
                  )}
                  <Badge variant="neutral" size="sm">
                    {assmt.difficulty}
                  </Badge>
                </div>
                <CardTitle className="text-base line-clamp-2">{assmt.title}</CardTitle>
              </CardHeader>

              <CardContent className="p-5 pt-1 space-y-4">
                <div className="flex flex-wrap gap-2 text-xs text-slate-600">
                  <span>{assmt.question_count} questions</span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    {assmt.time_limit_minutes
                      ? `${assmt.time_limit_minutes} min`
                      : "Untimed"}
                  </span>
                  <span>·</span>
                  <span>{assmt.attempts_count} attempts</span>
                </div>

                {assmt.best_score_percent !== null && (
                  <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2 flex items-center justify-between text-xs">
                    <span className="text-slate-600">Best / Latest Score</span>
                    <span className="font-bold text-slate-900">
                      {assmt.best_score_percent.toFixed(1)}%
                      {assmt.latest_score_percent !== null &&
                        assmt.latest_score_percent !== assmt.best_score_percent &&
                        ` (${assmt.latest_score_percent.toFixed(1)}%)`}
                    </span>
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <Button
                    size="sm"
                    className="flex-1"
                    onClick={() => void handleStartExam(assmt.id)}
                    disabled={actionLoadingId === assmt.id}
                    icon={<Play className="h-3.5 w-3.5" />}
                  >
                    {assmt.attempts_count > 0 ? "Take / Resume" : "Start Exam"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleOpenHistory(assmt.id)}
                    disabled={actionLoadingId === assmt.id}
                    title="Attempt History"
                    icon={<History className="h-3.5 w-3.5" />}
                  >
                    History
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void handleDeleteAssessment(assmt.id)}
                    disabled={actionLoadingId === assmt.id}
                    aria-label={`Delete ${assmt.title}`}
                    icon={<Trash2 className="h-3.5 w-3.5 text-rose-500" />}
                  >
                    <span className="sr-only">Delete</span>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : null}
    </div>
  );
}
