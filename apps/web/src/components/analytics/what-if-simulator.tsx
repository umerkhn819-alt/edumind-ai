"use client";

import { useEffect, useState } from "react";
import { Loader2, SlidersHorizontal, TrendingDown, TrendingUp } from "lucide-react";
import { mlApi } from "@/lib/api-client";
import type { ApiWhatIfSimulationResponse } from "@/types/api";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface WhatIfSimulatorProps {
  courseId?: string;
  initialMastery?: number;
}

export function WhatIfSimulator({
  courseId,
  initialMastery = 65,
}: WhatIfSimulatorProps) {
  const [consistencyDays, setConsistencyDays] = useState(8);
  const [taskCompletion, setTaskCompletion] = useState(80);
  const [flashcardRetention, setFlashcardRetention] = useState(85);
  const [conceptMastery, setConceptMastery] = useState(
    Math.round(Math.max(20, Math.min(95, initialMastery)))
  );
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard" | "mixed">("medium");

  const [result, setResult] = useState<ApiWhatIfSimulationResponse | null>(null);
  const [isCalculating, setIsCalculating] = useState(false);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      setIsCalculating(true);
      mlApi
        .simulate({
          course_id: courseId || null,
          target_consistency_days_14d: consistencyDays,
          target_task_completion_percent: taskCompletion,
          target_flashcard_retention_percent: flashcardRetention,
          target_concept_mastery_percent: conceptMastery,
          assessment_difficulty: difficulty,
        })
        .then((res) => {
          if (active) setResult(res);
        })
        .catch(() => {
          // Keep previous result cleanly
        })
        .finally(() => {
          if (active) setIsCalculating(false);
        });
    }, 280);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    courseId,
    consistencyDays,
    taskCompletion,
    flashcardRetention,
    conceptMastery,
    difficulty,
  ]);

  const delta = result?.delta_points ?? 0;

  return (
    <Card className="border-slate-200">
      <CardHeader className="pb-3 border-b border-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-indigo-600" />
              Interactive &ldquo;What-If&rdquo; Score Simulator
            </CardTitle>
            <CardDescription className="mt-0.5">
              Adjust study consistency, task adherence, retention, and mastery to see live ML score projections.
            </CardDescription>
          </div>
          {isCalculating && (
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Computing...
            </span>
          )}
        </div>
      </CardHeader>

      <CardContent className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-7 space-y-4">
          <div>
            <div className="flex justify-between text-xs font-medium text-slate-700 mb-1">
              <label htmlFor="sim-mastery">Target BKT Concept Mastery</label>
              <span className="font-bold text-indigo-700">{conceptMastery}%</span>
            </div>
            <input
              id="sim-mastery"
              type="range"
              min={20}
              max={100}
              value={conceptMastery}
              onChange={(e) => setConceptMastery(Number(e.target.value))}
              className="w-full accent-indigo-600 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs font-medium text-slate-700 mb-1">
              <label htmlFor="sim-retention">FSRS Flashcard Retention</label>
              <span className="font-bold text-purple-700">{flashcardRetention}%</span>
            </div>
            <input
              id="sim-retention"
              type="range"
              min={20}
              max={100}
              value={flashcardRetention}
              onChange={(e) => setFlashcardRetention(Number(e.target.value))}
              className="w-full accent-purple-600 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs font-medium text-slate-700 mb-1">
              <label htmlFor="sim-tasks">Study Plan Task Completion</label>
              <span className="font-bold text-emerald-700">{taskCompletion}%</span>
            </div>
            <input
              id="sim-tasks"
              type="range"
              min={0}
              max={100}
              value={taskCompletion}
              onChange={(e) => setTaskCompletion(Number(e.target.value))}
              className="w-full accent-emerald-600 cursor-pointer"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div>
              <div className="flex justify-between text-xs font-medium text-slate-700 mb-1">
                <label htmlFor="sim-days">Active Study Days (14d)</label>
                <span className="font-bold text-slate-900">{consistencyDays}/14 days</span>
              </div>
              <input
                id="sim-days"
                type="range"
                min={0}
                max={14}
                value={consistencyDays}
                onChange={(e) => setConsistencyDays(Number(e.target.value))}
                className="w-full accent-slate-700 cursor-pointer"
              />
            </div>

            <div>
              <label
                htmlFor="sim-diff"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Upcoming Exam Difficulty
              </label>
              <select
                id="sim-diff"
                value={difficulty}
                onChange={(e) =>
                  setDifficulty(
                    e.target.value as "easy" | "medium" | "hard" | "mixed"
                  )
                }
                className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
                <option value="mixed">Mixed</option>
              </select>
            </div>
          </div>
        </div>

        {/* Live Projected Output */}
        <div className="lg:col-span-5">
          <div className="rounded-2xl border border-indigo-200 bg-linear-to-br from-indigo-50 via-white to-purple-50 p-5 space-y-3 text-center">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Simulated Projected Score
            </div>
            <div className="text-4xl font-bold text-indigo-700">
              {result ? `${result.simulated_score_percent.toFixed(1)}%` : "—"}
            </div>

            {result && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Badge
                  variant={delta > 0 ? "success" : delta < 0 ? "warning" : "neutral"}
                  size="sm"
                >
                  {delta >= 0 ? (
                    <TrendingUp className="h-3 w-3" />
                  ) : (
                    <TrendingDown className="h-3 w-3" />
                  )}
                  {delta >= 0 ? "+" : ""}
                  {delta.toFixed(1)} pts vs current
                </Badge>
                <Badge variant="info" size="sm">
                  Pass Prob: {result.simulated_pass_probability_percent.toFixed(0)}%
                </Badge>
              </div>
            )}

            {result?.baseline_score_percent !== null &&
              result?.baseline_score_percent !== undefined && (
                <p className="text-[11px] text-slate-500">
                  Current baseline: {result.baseline_score_percent.toFixed(1)}% (
                  {result.model_mode === "sklearn_hybrid"
                    ? "scikit-learn Ridge"
                    : "Personal Trajectory"}
                  )
                </p>
              )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
