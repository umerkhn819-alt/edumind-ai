"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Flag,
  Loader2,
  Send,
} from "lucide-react";
import { assessmentsApi } from "@/lib/api-client";
import type {
  ApiAssessmentAttemptActive,
  ApiAssessmentAttemptDetail,
} from "@/types/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress-bar";

interface ExamRunnerProps {
  attempt: ApiAssessmentAttemptActive;
  onSubmitted: (report: ApiAssessmentAttemptDetail) => void;
  onExit: () => void;
}

function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function ExamRunner({ attempt, onSubmitted, onExit }: ExamRunnerProps) {
  const storageKey = `edumind_exam_draft_${attempt.id}`;

  const [answers, setAnswers] = useState<Record<string, string>>(() => {
    const serverDraft = attempt.draft_answers || {};
    if (typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as { answers?: Record<string, string> };
          return { ...serverDraft, ...(parsed.answers || {}) };
        }
      } catch {
        // Ignore corrupt local draft
      }
    }
    return serverDraft;
  });

  const [flaggedIds, setFlaggedIds] = useState<string[]>(() => {
    return attempt.flagged_question_ids || [];
  });
  const [currentIndex, setCurrentIndex] = useState(0);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [secondsLeft, setSecondsLeft] = useState<number | null>(() => {
    if (!attempt.expires_at) return null;
    return Math.max(
      0,
      Math.floor((new Date(attempt.expires_at).getTime() - Date.now()) / 1000)
    );
  });

  const autoSubmittedRef = useRef(false);
  const answersRef = useRef(answers);
  const flaggedRef = useRef(flaggedIds);

  useEffect(() => {
    answersRef.current = answers;
    flaggedRef.current = flaggedIds;
  }, [answers, flaggedIds]);

  const currentQuestion = attempt.questions[currentIndex];
  const answeredCount = useMemo(
    () =>
      attempt.questions.filter((q) => (answers[q.id] || "").trim().length > 0)
        .length,
    [attempt.questions, answers]
  );

  // Save draft to localStorage immediately + debounce server sync
  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(
          storageKey,
          JSON.stringify({ answers, flaggedIds })
        );
      } catch {
        // Ignore quota error
      }
    }
    const timer = window.setTimeout(() => {
      setSaveState("saving");
      assessmentsApi
        .saveAttemptDraft(attempt.id, {
          answers,
          flagged_question_ids: flaggedIds,
        })
        .then(() => setSaveState("saved"))
        .catch(() => setSaveState("idle"));
    }, 650);

    return () => window.clearTimeout(timer);
  }, [answers, flaggedIds, attempt.id, storageKey]);

  const executeSubmit = useCallback(
    async (timedOut: boolean) => {
      if (isSubmitting) return;
      setIsSubmitting(true);
      setSubmitError(null);
      try {
        const report = await assessmentsApi.submitAttempt(attempt.id, {
          answers: answersRef.current,
          flagged_question_ids: flaggedRef.current,
          timed_out: timedOut,
        });
        if (typeof window !== "undefined") {
          window.localStorage.removeItem(storageKey);
        }
        onSubmitted(report);
      } catch (err) {
        setSubmitError(
          err instanceof Error ? err.message : "Failed to submit assessment."
        );
        setIsSubmitting(false);
      }
    },
    [attempt.id, isSubmitting, onSubmitted, storageKey]
  );

  // Live countdown timer with automatic submission on expiry
  useEffect(() => {
    if (!attempt.expires_at) return;
    const expiresMs = new Date(attempt.expires_at).getTime();

    const interval = window.setInterval(() => {
      const remaining = Math.max(0, Math.floor((expiresMs - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        window.clearInterval(interval);
        void executeSubmit(true);
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [attempt.expires_at, executeSubmit]);

  const setQuestionAnswer = (questionId: string, val: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: val }));
  };

  const toggleFlag = (questionId: string) => {
    setFlaggedIds((prev) =>
      prev.includes(questionId)
        ? prev.filter((id) => id !== questionId)
        : [...prev, questionId]
    );
  };

  const timerUrgencyClass =
    secondsLeft === null
      ? "bg-slate-100 text-slate-700 border-slate-200"
      : secondsLeft <= 30
      ? "bg-rose-50 text-rose-700 border-rose-300 animate-pulse"
      : secondsLeft <= 120
      ? "bg-amber-50 text-amber-800 border-amber-300"
      : "bg-indigo-50 text-indigo-800 border-indigo-200";

  return (
    <div className="space-y-5">
      {/* Top Exam Control Bar */}
      <Card>
        <CardContent className="p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              {attempt.course_code && (
                <Badge variant="primary" size="sm">
                  {attempt.course_code}
                </Badge>
              )}
              <Badge variant="neutral" size="sm">
                {attempt.assessment_mode.replace("_", " ")}
              </Badge>
              <span className="text-xs text-slate-500">
                {saveState === "saving"
                  ? "Saving draft..."
                  : saveState === "saved"
                  ? "Draft synced"
                  : ""}
              </span>
            </div>
            <h2 className="text-lg font-bold text-slate-900">
              {attempt.assessment_title}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {secondsLeft !== null && (
              <div
                aria-label="Time remaining"
                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-mono font-bold ${timerUrgencyClass}`}
              >
                <Clock className="h-4 w-4" />
                <span>{formatCountdown(secondsLeft)}</span>
              </div>
            )}
            <Button variant="ghost" size="sm" onClick={onExit} disabled={isSubmitting}>
              Pause & Exit
            </Button>
            <Button
              size="sm"
              onClick={() => setShowConfirmModal(true)}
              disabled={isSubmitting}
              icon={<Send className="h-3.5 w-3.5" />}
            >
              Submit Exam
            </Button>
          </div>
        </CardContent>
      </Card>

      {submitError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {submitError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
        {/* Question Navigator Sidebar */}
        <Card className="lg:col-span-1 h-fit">
          <CardContent className="p-4 space-y-4">
            <ProgressBar
              value={answeredCount}
              max={attempt.questions.length}
              label={`Answered (${answeredCount}/${attempt.questions.length})`}
              size="sm"
            />
            <div className="grid grid-cols-5 sm:grid-cols-8 lg:grid-cols-4 gap-2">
              {attempt.questions.map((q, idx) => {
                const isCurrent = idx === currentIndex;
                const isAnswered = (answers[q.id] || "").trim().length > 0;
                const isFlagged = flaggedIds.includes(q.id);
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    aria-label={`Question ${idx + 1}${isFlagged ? " flagged" : ""}`}
                    className={`relative h-9 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                      isCurrent
                        ? "border-indigo-600 bg-indigo-600 text-white"
                        : isAnswered
                        ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {idx + 1}
                    {isFlagged && (
                      <span
                        title="Marked for review"
                        className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-white"
                      />
                    )}
                  </button>
                );
              })}
            </div>
            <div className="text-[11px] text-slate-500 space-y-1 pt-2 border-t border-slate-100">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500 inline-block" />
                Answered
              </div>
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500 inline-block" />
                Marked for review ({flaggedIds.length})
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Active Question Panel */}
        {currentQuestion && (
          <Card className="lg:col-span-3">
            <CardContent className="p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="neutral" size="sm">
                    Question {currentIndex + 1} of {attempt.questions.length}
                  </Badge>
                  <Badge variant="info" size="sm">
                    {currentQuestion.question_type.replace("_", " ")}
                  </Badge>
                  <Badge variant="purple" size="sm">
                    {currentQuestion.topic}
                  </Badge>
                  <Badge variant="default" size="sm">
                    {currentQuestion.difficulty}
                  </Badge>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant={
                    flaggedIds.includes(currentQuestion.id) ? "secondary" : "outline"
                  }
                  onClick={() => toggleFlag(currentQuestion.id)}
                  icon={
                    <Flag
                      className={`h-3.5 w-3.5 ${
                        flaggedIds.includes(currentQuestion.id)
                          ? "text-amber-600 fill-amber-500"
                          : ""
                      }`}
                    />
                  }
                >
                  {flaggedIds.includes(currentQuestion.id)
                    ? "Marked for Review"
                    : "Mark for Review"}
                </Button>
              </div>

              <div className="text-base font-medium text-slate-900 leading-relaxed">
                {currentQuestion.prompt}
              </div>

              {/* Answer Input Control */}
              {currentQuestion.options && currentQuestion.options.length > 0 ? (
                <div className="space-y-2.5">
                  {currentQuestion.options.map((opt, oIdx) => {
                    const selected = answers[currentQuestion.id] === opt;
                    const optionLetter = String.fromCharCode(65 + oIdx);
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setQuestionAnswer(currentQuestion.id, opt)}
                        className={`w-full flex items-center gap-3 rounded-xl border p-3.5 text-left text-sm transition-colors cursor-pointer ${
                          selected
                            ? "border-indigo-600 bg-indigo-50/70 text-indigo-950 font-medium"
                            : "border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50"
                        }`}
                      >
                        <span
                          className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                            selected
                              ? "bg-indigo-600 text-white"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {optionLetter}
                        </span>
                        <span className="flex-1">{opt}</span>
                        {selected && (
                          <CheckCircle2 className="h-4 w-4 text-indigo-600 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div>
                  <label
                    htmlFor={`answer-${currentQuestion.id}`}
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2"
                  >
                    Your Written Response
                  </label>
                  <textarea
                    id={`answer-${currentQuestion.id}`}
                    rows={5}
                    value={answers[currentQuestion.id] || ""}
                    onChange={(e) =>
                      setQuestionAnswer(currentQuestion.id, e.target.value)
                    }
                    placeholder="Explain your reasoning clearly using concepts from your course materials..."
                    className="w-full rounded-xl border border-slate-300 bg-white p-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              )}

              {/* Navigation Footer */}
              <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                <Button
                  variant="outline"
                  onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                  disabled={currentIndex === 0}
                  icon={<ArrowLeft className="h-4 w-4" />}
                >
                  Previous
                </Button>

                {currentIndex < attempt.questions.length - 1 ? (
                  <Button
                    onClick={() =>
                      setCurrentIndex((i) =>
                        Math.min(attempt.questions.length - 1, i + 1)
                      )
                    }
                  >
                    Next
                    <ArrowRight className="h-4 w-4 ml-1" />
                  </Button>
                ) : (
                  <Button
                    onClick={() => setShowConfirmModal(true)}
                    disabled={isSubmitting}
                    icon={<Send className="h-4 w-4" />}
                  >
                    Review & Submit
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Confirmation Dialog */}
      {showConfirmModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="submit-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3
                  id="submit-confirm-title"
                  className="text-base font-bold text-slate-900"
                >
                  Submit Assessment for Grading?
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  You have answered {answeredCount} of {attempt.questions.length}{" "}
                  questions
                  {flaggedIds.length > 0
                    ? ` and left ${flaggedIds.length} marked for review`
                    : ""}
                  . Once submitted, answers cannot be edited.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <Button
                variant="outline"
                onClick={() => setShowConfirmModal(false)}
                disabled={isSubmitting}
              >
                Continue Editing
              </Button>
              <Button
                onClick={() => void executeSubmit(false)}
                disabled={isSubmitting}
                icon={
                  isSubmitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )
                }
              >
                {isSubmitting ? "Grading..." : "Confirm Submit"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
