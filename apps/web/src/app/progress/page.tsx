"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  Award,
  BookOpen,
  Brain,
  CheckCircle2,
  Flame,
  Layers,
  Loader2,
  TrendingUp,
} from "lucide-react";
import { analyticsApi, coursesApi, mlApi } from "@/lib/api-client";
import type {
  ApiAnalyticsOverview,
  ApiCourse,
  ApiMLOverview,
} from "@/types/api";
import { ActivityStackedChart } from "@/components/analytics/activity-stacked-chart";
import { AdaptivePathPanel } from "@/components/analytics/adaptive-path-panel";
import { ConceptMasteryCharts } from "@/components/analytics/concept-mastery-charts";
import { PerformancePredictionCard } from "@/components/analytics/performance-prediction-card";
import { ScoreTrajectoryChart } from "@/components/analytics/score-trajectory-chart";
import { WhatIfSimulator } from "@/components/analytics/what-if-simulator";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ProgressBar } from "@/components/ui/progress-bar";

export default function ProgressPage() {
  const [courses, setCourses] = useState<ApiCourse[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [analytics, setAnalytics] = useState<ApiAnalyticsOverview | null>(null);
  const [mlData, setMlData] = useState<ApiMLOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRetraining, setIsRetraining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async (courseId?: string) => {
    setError(null);
    try {
      const [overviewRes, mlRes, courseList] = await Promise.all([
        analyticsApi.overview(),
        mlApi.overview(courseId || undefined),
        coursesApi.list(),
      ]);
      setAnalytics(overviewRes);
      setMlData(mlRes);
      setCourses(courseList);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load ML learning intelligence."
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      analyticsApi.overview(),
      mlApi.overview(selectedCourseId || undefined),
      coursesApi.list(),
    ])
      .then(([overviewRes, mlRes, courseList]) => {
        if (!active) return;
        setAnalytics(overviewRes);
        setMlData(mlRes);
        setCourses(courseList);
        setError(null);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load ML learning intelligence."
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedCourseId]);

  const handleRetrain = async () => {
    setIsRetraining(true);
    setError(null);
    try {
      await mlApi.retrain();
      await loadAll(selectedCourseId || undefined);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to retrain ML model."
      );
    } finally {
      setIsRetraining(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-500 gap-2 text-sm">
        <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
        Running Bayesian Knowledge Tracing & performance prediction models...
      </div>
    );
  }

  if (error || !analytics || !mlData) {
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

  const { prediction, knowledge_tracing, adaptive_path } = mlData;

  return (
    <div className="space-y-6 pb-10">
      {/* Header + Course Scope Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Adaptive Learning Intelligence
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Live ML performance forecasts, Bayesian Knowledge Tracing mastery timelines, and ZPD-calibrated study paths.
          </p>
        </div>

        {courses.length > 0 && (
          <select
            aria-label="Filter ML intelligence by course"
            value={selectedCourseId}
            onChange={(e) => setSelectedCourseId(e.target.value)}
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
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
              <span>BKT Avg Mastery</span>
              <Brain className="h-4 w-4 text-purple-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">
              {knowledge_tracing.tracked_topics_count > 0
                ? `${knowledge_tracing.average_mastery_percent.toFixed(1)}%`
                : `${analytics.overall_progress_percent.toFixed(1)}%`}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {knowledge_tracing.tracked_topics_count} tracked concepts ·{" "}
              {knowledge_tracing.decaying_topics_count} decaying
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
              {analytics.average_score_percent !== null
                ? `${analytics.average_score_percent.toFixed(1)}%`
                : "—"}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Across {analytics.total_attempts} completed{" "}
              {analytics.total_attempts === 1 ? "attempt" : "attempts"}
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
              {analytics.study_streak_days}{" "}
              {analytics.study_streak_days === 1 ? "Day" : "Days"}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {analytics.tasks_completed_7d} tasks done in 7 days
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
              <span>FSRS Retention</span>
              <Layers className="h-4 w-4 text-indigo-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">
              {analytics.flashcard_reviews_7d} reviews
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {analytics.flashcards_due} due of {analytics.flashcards_total} cards
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 1. ML Performance Prediction + Feature Attribution */}
      <PerformancePredictionCard
        prediction={prediction}
        onRetrain={() => void handleRetrain()}
        isRetraining={isRetraining}
      />

      {/* 2. Score Forecast Trajectory + Stacked Study Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ScoreTrajectoryChart points={prediction.trajectory_series} />
        <ActivityStackedChart activity={analytics.weekly_activity} />
      </div>

      {/* 3. BKT Concept Mastery Evolution LineChart & Competency Radar */}
      <ConceptMasteryCharts knowledgeTracing={knowledge_tracing} />

      {/* 4. Interactive What-If Score Simulator */}
      <WhatIfSimulator
        courseId={selectedCourseId || undefined}
        initialMastery={
          knowledge_tracing.tracked_topics_count > 0
            ? knowledge_tracing.average_mastery_percent
            : 65
        }
      />

      {/* 5. ML-Ranked Adaptive Learning Path */}
      <AdaptivePathPanel items={adaptive_path} />

      {/* 6. BKT Concept State Table */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-indigo-600" />
            Tracked Concepts & Decay Diagnostics ({knowledge_tracing.concepts.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-5 pt-0">
          {knowledge_tracing.concepts.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">
              No concepts tracked yet. Complete assessments or review flashcards to initialize Bayesian Knowledge Tracing states.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {knowledge_tracing.concepts.map((c) => (
                <div
                  key={`${c.course_id}-${c.topic}`}
                  className="rounded-xl border border-slate-200 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Badge variant="primary" size="sm">
                        {c.course_code}
                      </Badge>
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {c.topic}
                      </span>
                    </div>
                    <Badge
                      variant={
                        c.status === "mastered"
                          ? "success"
                          : c.status === "decaying" || c.status === "at_risk"
                          ? "warning"
                          : "info"
                      }
                      size="sm"
                    >
                      {c.status === "mastered" ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : (
                        <AlertTriangle className="h-3 w-3" />
                      )}
                      {c.status}
                    </Badge>
                  </div>

                  <ProgressBar
                    value={c.decayed_mastery_percent}
                    label={`Live BKT Mastery (${c.correct_count}/${c.evidence_count} correct · Conf ${Math.round(c.confidence_score * 100)}%)`}
                    variant={
                      c.decayed_mastery_percent >= 75
                        ? "emerald"
                        : c.decayed_mastery_percent >= 50
                        ? "amber"
                        : "primary"
                    }
                    size="sm"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span>
                      Peak: {c.mastery_percent.toFixed(0)}%
                      {c.decay_delta_percent >= 1
                        ? ` (−${c.decay_delta_percent.toFixed(0)}% decay)`
                        : ""}
                      {" · "}
                      {c.days_since_practiced < 1
                        ? "Practiced today"
                        : `${c.days_since_practiced.toFixed(0)}d ago`}
                    </span>
                    <Badge variant="purple" size="sm">
                      ZPD: {c.recommended_difficulty}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 7. Course-Wise Prediction Summary */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Course-Wise Forecast & Mastery</CardTitle>
        </CardHeader>
        <CardContent className="p-5 pt-0">
          {prediction.course_predictions.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="No courses tracked yet"
              description="Create or enroll in courses to track materials, assessments, flashcards, and ML forecasts."
              action={
                <Link href="/courses">
                  <Button size="sm">Browse Courses</Button>
                </Link>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {prediction.course_predictions.map((cp) => (
                <div
                  key={cp.course_id}
                  className="rounded-xl border border-slate-200 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Badge variant="primary" size="sm">
                        {cp.course_code}
                      </Badge>
                      <h3 className="text-sm font-bold text-slate-900 mt-1">
                        {cp.course_title}
                      </h3>
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-slate-500">ML Forecast</div>
                      <div className="text-lg font-bold text-indigo-700">
                        {cp.predicted_score_percent !== null
                          ? `${cp.predicted_score_percent.toFixed(1)}%`
                          : "—"}
                      </div>
                    </div>
                  </div>

                  <ProgressBar
                    value={cp.mean_concept_mastery_percent}
                    label="Decayed BKT Mastery"
                    size="sm"
                  />

                  <div className="grid grid-cols-2 gap-2 text-xs text-slate-600">
                    <span>
                      Pass Prob:{" "}
                      {cp.pass_probability_percent !== null
                        ? `${cp.pass_probability_percent.toFixed(0)}%`
                        : "—"}
                    </span>
                    <span>Attempts: {cp.attempts_count}</span>
                    <span>Retention: {cp.flashcard_retention_percent.toFixed(0)}%</span>
                    <span>Tasks: {cp.task_completion_percent.toFixed(0)}%</span>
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
