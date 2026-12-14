"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  Flame,
  Layers,
  Loader2,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { analyticsApi } from "@/lib/api-client";
import type { ApiAnalyticsOverview } from "@/types/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ProgressBar } from "@/components/ui/progress-bar";

export default function ProgressPage() {
  const [data, setData] = useState<ApiAnalyticsOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    analyticsApi
      .overview()
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load learning analytics."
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

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-500 gap-2 text-sm">
        <Loader2 className="h-4 w-4 animate-spin" />
        Computing live learning analytics...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div
        role="alert"
        className="flex items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
      >
        <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
        <span>{error || "Analytics are currently unavailable."}</span>
      </div>
    );
  }

  const maxDailyActions = Math.max(
    1,
    ...data.weekly_activity.map((d) => d.total_actions)
  );

  return (
    <div className="space-y-6 pb-10">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Learning Analytics & Progress
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Real-time performance metrics, explainable weak topic detection, and personalized study paths derived from your history.
        </p>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
              <span>Overall Mastery</span>
              <TrendingUp className="h-4 w-4 text-indigo-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">
              {data.overall_progress_percent.toFixed(1)}%
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {data.documents_indexed_count}/{data.documents_total_count} documents indexed
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
              <span>Assessment Avg</span>
              <Award className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">
              {data.average_score_percent !== null
                ? `${data.average_score_percent.toFixed(1)}%`
                : "—"}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Across {data.total_attempts} completed{" "}
              {data.total_attempts === 1 ? "attempt" : "attempts"}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
              <span>Study Streak</span>
              <Flame className="h-4 w-4 text-amber-500" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">
              {data.study_streak_days}{" "}
              {data.study_streak_days === 1 ? "Day" : "Days"}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {data.tasks_completed_7d} tasks completed in last 7 days
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
              <span>Flashcard Retention</span>
              <Layers className="h-4 w-4 text-purple-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">
              {data.flashcard_reviews_7d} reviews
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {data.flashcards_due} due of {data.flashcards_total} cards (last 7d)
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 7-Day Activity & Score Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              7-Day Learning Activity Breakdown
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-0 space-y-4">
            <div className="grid grid-cols-7 gap-2 items-end h-40 pt-4">
              {data.weekly_activity.map((day) => {
                const heightPct = Math.round(
                  (day.total_actions / maxDailyActions) * 100
                );
                return (
                  <div
                    key={day.date}
                    className="flex flex-col items-center justify-end h-full gap-1.5"
                    title={`${day.date}: ${day.assessments_submitted} exams, ${day.flashcard_reviews} reviews, ${day.tasks_completed} tasks, ${day.tutor_messages} tutor prompts`}
                  >
                    <span className="text-[11px] font-semibold text-slate-600">
                      {day.total_actions}
                    </span>
                    <div className="w-full max-w-[34px] bg-slate-100 rounded-md h-24 flex items-end overflow-hidden">
                      <div
                        className="w-full bg-indigo-600 rounded-t-md transition-all"
                        style={{ height: `${Math.max(day.total_actions > 0 ? 10 : 0, heightPct)}%` }}
                      />
                    </div>
                    <span className="text-[11px] text-slate-500">{day.label}</span>
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-slate-500">
              Counts submitted assessments, FSRS flashcard reviews, completed planner tasks, and AI Tutor prompts.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Assessment Score Trend</CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-0">
            {data.score_trend.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">
                Complete your first assessment to see score progression over time.
              </p>
            ) : (
              <div className="space-y-3">
                {data.score_trend.slice(-6).map((pt) => (
                  <div key={pt.attempt_id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800 truncate pr-2">
                        {pt.course_code ? `[${pt.course_code}] ` : ""}
                        {pt.assessment_title}
                      </span>
                      <span className="text-slate-500 shrink-0">
                        {new Date(pt.submitted_at).toLocaleDateString()}
                      </span>
                    </div>
                    <ProgressBar
                      value={pt.score_percent}
                      variant={
                        pt.score_percent >= 75
                          ? "emerald"
                          : pt.score_percent >= 50
                          ? "amber"
                          : "primary"
                      }
                      size="sm"
                    />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Weak vs Strong Topics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              Weak Topics Detected ({data.weak_topics.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-0 space-y-3">
            {data.weak_topics.length === 0 ? (
              <p className="text-sm text-slate-500 py-4">
                No weak topics flagged yet. Topics under 70% assessment accuracy or with repeated misunderstanding signals appear here.
              </p>
            ) : (
              data.weak_topics.map((wt, idx) => (
                <div
                  key={`${wt.topic}-${idx}`}
                  className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {wt.course_code && (
                        <Badge variant="primary" size="sm">
                          {wt.course_code}
                        </Badge>
                      )}
                      <span className="text-sm font-semibold text-slate-900">
                        {wt.topic}
                      </span>
                    </div>
                    <Badge
                      variant={wt.severity === "high" ? "warning" : "info"}
                      size="sm"
                    >
                      {wt.accuracy_percent.toFixed(0)}% accuracy
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-600">{wt.reason}</p>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-slate-500">
                      {wt.recommended_action}
                    </span>
                    <Link
                      href={wt.course_id ? `/tutor?course_id=${wt.course_id}` : "/tutor"}
                    >
                      <Button size="sm" variant="outline">
                        Review
                      </Button>
                    </Link>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Mastered Topics ({data.strong_topics.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-0 space-y-3">
            {data.strong_topics.length === 0 ? (
              <p className="text-sm text-slate-500 py-4">
                Topics scoring 75% or higher on assessments will appear here as verified strengths.
              </p>
            ) : (
              data.strong_topics.map((st, idx) => (
                <div
                  key={`${st.topic}-${idx}`}
                  className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      {st.course_code && (
                        <Badge variant="primary" size="sm">
                          {st.course_code}
                        </Badge>
                      )}
                      <span className="text-sm font-semibold text-slate-900">
                        {st.topic}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">{st.reason}</p>
                  </div>
                  <Badge variant="success" size="sm">
                    {st.accuracy_percent.toFixed(0)}%
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Personalized Learning Path */}
      {data.recommendations.length > 0 && (
        <Card className="border-indigo-100">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-indigo-600" />
              Personalized Learning Path
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-0 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {data.recommendations.map((rec, idx) => (
              <div
                key={`${rec.category}-${idx}`}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        rec.priority === "high"
                          ? "warning"
                          : rec.priority === "medium"
                          ? "info"
                          : "neutral"
                      }
                      size="sm"
                    >
                      {rec.priority} priority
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
                  <Button size="sm" variant="outline" className="w-full">
                    {rec.action_label}
                  </Button>
                </Link>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Course Progress Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Course-Wise Progress</CardTitle>
        </CardHeader>
        <CardContent className="p-5 pt-0">
          {data.course_progress.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="No courses tracked yet"
              description="Create or enroll in courses to track materials, assessments, flashcards, and planner completion."
              action={
                <Link href="/courses">
                  <Button size="sm">Browse Courses</Button>
                </Link>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {data.course_progress.map((cp) => (
                <div
                  key={cp.course_id}
                  className="rounded-xl border border-slate-200 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <Badge variant="primary" size="sm">
                        {cp.course_code}
                      </Badge>
                      <h3 className="text-sm font-bold text-slate-900 mt-1">
                        {cp.title}
                      </h3>
                    </div>
                    <span className="text-sm font-bold text-indigo-700">
                      {cp.mastery_percent.toFixed(0)}%
                    </span>
                  </div>

                  <ProgressBar value={cp.mastery_percent} size="sm" showPercentage={false} />

                  <div className="grid grid-cols-2 gap-2 text-xs text-slate-600">
                    <span>
                      Docs: {cp.indexed_documents_count}/{cp.documents_count} ready
                    </span>
                    <span>
                      Quiz avg:{" "}
                      {cp.average_score_percent !== null
                        ? `${cp.average_score_percent.toFixed(1)}%`
                        : "—"}
                    </span>
                    <span>
                      Flashcards: {cp.flashcards_total} ({cp.flashcards_due} due)
                    </span>
                    <span>
                      Tasks: {cp.tasks_completed}/{cp.tasks_total} done
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
