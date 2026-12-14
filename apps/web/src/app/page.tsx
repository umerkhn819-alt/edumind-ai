"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Flame,
  Layers,
  Loader2,
  MessageSquare,
  Plus,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { analyticsApi, coursesApi } from "@/lib/api-client";
import type { ApiCourse, ApiDashboardOverview } from "@/types/api";
import { WelcomeBanner } from "@/components/dashboard/welcome-banner";
import { ApiCourseCard } from "@/components/courses/api-course-card";
import { TutorLauncherCard } from "@/components/dashboard/tutor-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ProgressBar } from "@/components/ui/progress-bar";

export default function DashboardPage() {
  const { user } = useAuth();
  const [dashboard, setDashboard] = useState<ApiDashboardOverview | null>(null);
  const [courses, setCourses] = useState<ApiCourse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([analyticsApi.dashboard(), coursesApi.list()])
      .then(([dashData, courseList]) => {
        if (!active) return;
        setDashboard(dashData);
        setCourses(courseList);
        setError(null);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load dashboard data from the server."
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const firstName = user?.full_name.trim().split(/\s+/)[0] || "Student";
  const termLabel = user?.academic_term || "Academic Workspace";
  const summaryPill = isLoading
    ? "Loading workspace..."
    : dashboard
    ? `${dashboard.enrolled_courses_count} ${
        dashboard.enrolled_courses_count === 1 ? "course" : "courses"
      } · ${dashboard.study_streak_days}-day streak`
    : `${courses.length} courses`;

  const maxWeekly = Math.max(
    1,
    ...(dashboard?.weekly_activity.map((d) => d.total_actions) || [1])
  );

  return (
    <div className="space-y-8 pb-10">
      {/* 1. Welcome Banner */}
      <WelcomeBanner
        studentName={firstName}
        term={termLabel}
        nextMilestone={summaryPill}
        subtitle={
          dashboard && dashboard.due_flashcards_count > 0
            ? `You have ${dashboard.due_flashcards_count} flashcards due for FSRS review and ${dashboard.pending_tasks_count} pending study tasks.`
            : "Organize courses, ask your RAG-grounded AI Tutor, generate assessments, and track topic mastery in one workspace."
        }
      />

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 2. Live Learning Overview KPIs */}
      {isLoading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-10 text-xs text-slate-500 gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
          <span>Loading live learning metrics...</span>
        </div>
      ) : dashboard ? (
        <section aria-label="Learning Overview Metrics">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500 uppercase tracking-wider">
                  <span>Overall Progress</span>
                  <TrendingUp className="h-4 w-4 text-indigo-600" />
                </div>
                <div className="mt-2.5 text-2xl font-bold text-slate-900">
                  {dashboard.overall_progress_percent.toFixed(1)}%
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {dashboard.documents_indexed_count}/{dashboard.documents_total_count} docs indexed
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500 uppercase tracking-wider">
                  <span>Assessment Score</span>
                  <Award className="h-4 w-4 text-emerald-600" />
                </div>
                <div className="mt-2.5 text-2xl font-bold text-slate-900">
                  {dashboard.average_score_percent !== null
                    ? `${dashboard.average_score_percent.toFixed(1)}%`
                    : "—"}
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {dashboard.completed_assessments_count} completed attempts
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500 uppercase tracking-wider">
                  <span>Due Flashcards</span>
                  <Layers className="h-4 w-4 text-purple-600" />
                </div>
                <div className="mt-2.5 text-2xl font-bold text-slate-900">
                  {dashboard.due_flashcards_count}
                </div>
                <Link
                  href="/flashcards?due_only=true"
                  className="text-xs font-medium text-indigo-600 hover:text-indigo-700 mt-1 inline-block"
                >
                  Open review queue →
                </Link>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500 uppercase tracking-wider">
                  <span>Study Streak</span>
                  <Flame className="h-4 w-4 text-amber-500" />
                </div>
                <div className="mt-2.5 text-2xl font-bold text-slate-900">
                  {dashboard.study_streak_days}{" "}
                  {dashboard.study_streak_days === 1 ? "Day" : "Days"}
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {dashboard.pending_tasks_count} pending planner tasks
                </p>
              </CardContent>
            </Card>
          </div>
        </section>
      ) : null}

      {/* 3. AI Tutor Launcher */}
      <section aria-label="AI Academic Tutor Access">
        <TutorLauncherCard />
      </section>

      {/* 4. Recommended Next Actions & Weak/Strong Topics */}
      {dashboard && (
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2">
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <CardTitle className="text-base flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                Recommended Next Actions
              </CardTitle>
              <Link
                href="/progress"
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
              >
                Full Learning Path →
              </Link>
            </CardHeader>
            <CardContent className="p-5 pt-0 space-y-2.5">
              {dashboard.recommendations.length === 0 ? (
                <p className="text-sm text-slate-500 py-4">
                  Upload course documents, attempt a diagnostic quiz, or build a study plan to receive personalized recommendations.
                </p>
              ) : (
                dashboard.recommendations.slice(0, 4).map((rec, i) => (
                  <div
                    key={`${rec.category}-${i}`}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={rec.priority === "high" ? "warning" : "info"}
                          size="sm"
                        >
                          {rec.priority}
                        </Badge>
                        {rec.course_code && (
                          <Badge variant="primary" size="sm">
                            {rec.course_code}
                          </Badge>
                        )}
                      </div>
                      <div className="text-sm font-semibold text-slate-900">
                        {rec.title}
                      </div>
                      <p className="text-xs text-slate-600">{rec.description}</p>
                    </div>
                    <Link href={rec.action_href}>
                      <Button size="sm" variant="outline">
                        {rec.action_label}
                      </Button>
                    </Link>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Strong & Weak Topics</CardTitle>
            </CardHeader>
            <CardContent className="p-5 pt-0 space-y-3">
              {dashboard.weak_topics.length === 0 &&
              dashboard.strong_topics.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">
                  Complete an assessment in Exams & Quizzes to unlock explainable topic mastery diagnostics.
                </p>
              ) : (
                <>
                  {dashboard.weak_topics.slice(0, 3).map((wt, i) => (
                    <div
                      key={`w-${i}`}
                      className="rounded-lg border border-amber-200 bg-amber-50/50 p-2.5 flex items-center justify-between text-xs"
                    >
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 truncate">
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                        {wt.topic}
                      </span>
                      <span className="font-bold text-amber-700 shrink-0">
                        {wt.accuracy_percent.toFixed(0)}%
                      </span>
                    </div>
                  ))}
                  {dashboard.strong_topics.slice(0, 3).map((st, i) => (
                    <div
                      key={`s-${i}`}
                      className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-2.5 flex items-center justify-between text-xs"
                    >
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 truncate">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                        {st.topic}
                      </span>
                      <span className="font-bold text-emerald-700 shrink-0">
                        {st.accuracy_percent.toFixed(0)}%
                      </span>
                    </div>
                  ))}
                </>
              )}
            </CardContent>
          </Card>
        </section>
      )}

      {/* 5. Active Enrolled Courses */}
      <section aria-label="Course Overview" className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold tracking-tight text-slate-900">
              Active Courses
            </h3>
            <p className="text-xs text-slate-500">
              {courses.length} {courses.length === 1 ? "course" : "courses"} in your workspace
            </p>
          </div>
          <Link
            href="/courses"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
          >
            <span>Manage Courses</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {!isLoading && courses.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="No courses in your workspace yet"
            description="Create your first course on the My Courses page to upload documents and activate the AI Tutor."
            action={
              <Link href="/courses">
                <Button size="sm" icon={<Plus className="h-4 w-4" />}>
                  Go to My Courses
                </Button>
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {courses.slice(0, 4).map((course) => (
              <ApiCourseCard key={course.id} course={course} />
            ))}
          </div>
        )}
      </section>

      {/* 6. Recent Assessments, Study Tasks, Tutor Chats, & Weekly Rhythm */}
      {dashboard && (
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Upcoming Planner Tasks */}
          <Card>
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <CardTitle className="text-base flex items-center gap-2">
                <Calendar className="h-4 w-4 text-amber-600" />
                Upcoming Study Tasks
              </CardTitle>
              <Link
                href="/planner"
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
              >
                Planner →
              </Link>
            </CardHeader>
            <CardContent className="p-5 pt-0 space-y-2.5">
              {dashboard.upcoming_tasks.length === 0 ? (
                <p className="text-xs text-slate-500 py-3">
                  No pending study tasks. Add goals in Study Planner.
                </p>
              ) : (
                dashboard.upcoming_tasks.slice(0, 4).map((task) => (
                  <div
                    key={task.id}
                    className="rounded-lg border border-slate-200 p-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">
                        {task.title}
                      </div>
                      <div className="text-slate-500">
                        {task.course_code ? `${task.course_code} · ` : ""}
                        {task.estimated_minutes}m
                        {task.due_date ? ` · Due ${task.due_date}` : ""}
                      </div>
                    </div>
                    <Badge
                      variant={task.priority === "high" ? "warning" : "neutral"}
                      size="sm"
                    >
                      {task.priority}
                    </Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Recent Assessments */}
          <Card>
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <CardTitle className="text-base flex items-center gap-2">
                <Award className="h-4 w-4 text-emerald-600" />
                Recent Assessments
              </CardTitle>
              <Link
                href="/exams"
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
              >
                All Exams →
              </Link>
            </CardHeader>
            <CardContent className="p-5 pt-0 space-y-3">
              {dashboard.recent_assessments.length === 0 ? (
                <p className="text-xs text-slate-500 py-3">
                  No graded assessments yet. Generate a quiz in Exams & Quizzes.
                </p>
              ) : (
                dashboard.recent_assessments.slice(0, 4).map((att) => (
                  <div key={att.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800 truncate pr-2">
                        {att.assessment_title || "Assessment"}
                      </span>
                      <span className="font-bold text-slate-900 shrink-0">
                        {att.score_percent !== null
                          ? `${att.score_percent.toFixed(1)}%`
                          : "—"}
                      </span>
                    </div>
                    <ProgressBar
                      value={att.score_percent ?? 0}
                      size="sm"
                      showPercentage={false}
                    />
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Recent Tutor Conversations & 7-Day Activity */}
          <Card>
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <CardTitle className="text-base flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-indigo-600" />
                Recent AI Tutor Sessions
              </CardTitle>
              <Link
                href="/tutor"
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
              >
                Open Tutor →
              </Link>
            </CardHeader>
            <CardContent className="p-5 pt-0 space-y-3">
              {dashboard.recent_conversations.length === 0 ? (
                <p className="text-xs text-slate-500 py-2">
                  No AI Tutor conversations yet. Start a grounded session anytime.
                </p>
              ) : (
                <div className="space-y-2">
                  {dashboard.recent_conversations.slice(0, 3).map((conv) => (
                    <Link
                      key={conv.id}
                      href="/tutor"
                      className="block rounded-lg border border-slate-200 hover:border-indigo-200 hover:bg-indigo-50/40 p-2.5 transition-colors"
                    >
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {conv.title}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {conv.course_code ? `${conv.course_code} · ` : ""}
                        {conv.tutor_mode} mode
                      </div>
                    </Link>
                  ))}
                </div>
              )}

              <div className="pt-2 border-t border-slate-100">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  7-Day Activity
                </div>
                <div className="grid grid-cols-7 gap-1.5 items-end h-14">
                  {dashboard.weekly_activity.map((d) => (
                    <div
                      key={d.date}
                      className="flex flex-col items-center gap-1"
                      title={`${d.label}: ${d.total_actions} study actions`}
                    >
                      <div className="w-full bg-slate-100 rounded-sm h-9 flex items-end overflow-hidden">
                        <div
                          className="w-full bg-indigo-600 rounded-t-sm"
                          style={{
                            height: `${Math.max(
                              d.total_actions > 0 ? 15 : 0,
                              Math.round((d.total_actions / maxWeekly) * 100)
                            )}%`,
                          }}
                        />
                      </div>
                      <span className="text-[10px] text-slate-500">
                        {d.label.slice(0, 1)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        </section>
      )}
    </div>
  );
}
