"use client";

import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Info,
  RotateCcw,
  XCircle,
} from "lucide-react";
import type { ApiAssessmentAttemptDetail } from "@/types/api";
import { CitationCards } from "@/components/tutor/citation-cards";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress-bar";

interface AttemptReviewProps {
  report: ApiAssessmentAttemptDetail;
  onBack: () => void;
  onRetake: (assessmentId: string) => void;
}

function formatDuration(seconds: number | null): string {
  if (seconds === null || seconds < 0) return "—";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

export function AttemptReview({ report, onBack, onRetake }: AttemptReviewProps) {
  const score = report.score_percent ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          variant="outline"
          size="sm"
          onClick={onBack}
          icon={<ArrowLeft className="h-4 w-4" />}
        >
          Back to Assessments
        </Button>

        <Button
          size="sm"
          onClick={() => onRetake(report.assessment_id)}
          icon={<RotateCcw className="h-4 w-4" />}
        >
          Retake Assessment
        </Button>
      </div>

      {/* Summary Banner */}
      <Card>
        <CardContent className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              {report.course_code && (
                <Badge variant="primary" size="sm">
                  {report.course_code}
                </Badge>
              )}
              <Badge
                variant={report.status === "TIMED_OUT" ? "warning" : "success"}
                size="sm"
              >
                {report.status === "TIMED_OUT" ? "Auto-Submitted (Time Expired)" : "Graded"}
              </Badge>
            </div>
            <h2 className="text-xl font-bold text-slate-900">
              {report.assessment_title || "Assessment Review"}
            </h2>
            <p className="text-sm text-slate-500 flex items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" />
                Time taken: {formatDuration(report.duration_seconds)}
              </span>
              <span>
                Points: {report.points_earned ?? 0} / {report.points_possible ?? 0}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-4">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 px-6 py-4 text-center">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Final Score
              </div>
              <div
                className={`text-3xl font-bold mt-1 ${
                  score >= 75
                    ? "text-emerald-600"
                    : score >= 50
                    ? "text-amber-600"
                    : "text-rose-600"
                }`}
              >
                {score.toFixed(1)}%
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Topic Breakdown */}
      {report.topic_breakdown.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Topic-Wise Performance</CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-0 grid grid-cols-1 md:grid-cols-2 gap-4">
            {report.topic_breakdown.map((tb) => (
              <div
                key={tb.topic}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">{tb.topic}</span>
                  <span className="text-slate-500">
                    {tb.correct_count}/{tb.questions_count} correct
                  </span>
                </div>
                <ProgressBar
                  value={tb.accuracy_percent}
                  variant={
                    tb.accuracy_percent >= 75
                      ? "emerald"
                      : tb.accuracy_percent >= 50
                      ? "amber"
                      : "primary"
                  }
                  size="sm"
                />
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Question-by-question review */}
      <div className="space-y-4">
        <h3 className="text-base font-bold text-slate-900">
          Detailed Question Feedback & Answer Key
        </h3>
        {report.responses.map((item) => {
          const isUncertain =
            item.grading_method === "keyword_fallback" ||
            (item.grading_confidence !== null && item.grading_confidence < 0.75);

          return (
            <Card
              key={item.question_id}
              className={
                item.is_correct
                  ? "border-emerald-200"
                  : "border-rose-200/90"
              }
            >
              <CardContent className="p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                      {item.is_correct ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <XCircle className="h-4 w-4 text-rose-600" />
                      )}
                      Question {item.question_index + 1}
                    </span>
                    <Badge variant="purple" size="sm">
                      {item.topic}
                    </Badge>
                    <Badge variant="neutral" size="sm">
                      {item.score_awarded.toFixed(2)} / 1.0 pt
                    </Badge>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <Badge
                      variant={item.grading_method === "ai_rubric" ? "info" : "default"}
                      size="sm"
                    >
                      {item.grading_method === "ai_rubric"
                        ? "AI Rubric"
                        : item.grading_method === "keyword_fallback"
                        ? "Keyword Fallback"
                        : item.grading_method === "unanswered"
                        ? "Unanswered"
                        : "Exact Match"}
                    </Badge>
                    {item.grading_confidence !== null && (
                      <span>
                        Confidence: {Math.round(item.grading_confidence * 100)}%
                      </span>
                    )}
                  </div>
                </div>

                <p className="text-sm font-medium text-slate-900">{item.prompt}</p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <div className="font-semibold text-slate-600 mb-1">
                      Your Answer
                    </div>
                    <div className="text-slate-900">
                      {item.student_answer?.trim() || (
                        <span className="italic text-slate-400">No answer submitted</span>
                      )}
                    </div>
                  </div>
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
                    <div className="font-semibold text-emerald-800 mb-1">
                      Reference Answer
                    </div>
                    <div className="text-emerald-950">{item.correct_answer}</div>
                  </div>
                </div>

                {item.feedback && (
                  <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 text-xs text-slate-700">
                    <span className="font-semibold text-slate-900">Grader Feedback: </span>
                    {item.feedback}
                  </div>
                )}

                {isUncertain && (
                  <div className="flex items-start gap-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
                    <Info className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      Automated open-ended evaluation carries moderate confidence. Compare your answer directly with the reference answer and rubric below.
                    </span>
                  </div>
                )}

                <div className="text-xs text-slate-600 leading-relaxed">
                  <span className="font-semibold text-slate-800">Explanation: </span>
                  {item.explanation}
                </div>

                {item.citations.length > 0 && (
                  <CitationCards citations={item.citations} />
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
