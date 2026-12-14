"use client";

import { useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  Layers,
  Loader2,
  RotateCcw,
} from "lucide-react";
import { flashcardsApi } from "@/lib/api-client";
import type { ApiFlashcard } from "@/types/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress-bar";

interface FlashcardReviewSessionProps {
  initialQueue: ApiFlashcard[];
  onFinish: () => void;
}

const FSRS_RATINGS: {
  rating: 1 | 2 | 3 | 4;
  label: string;
  hint: string;
  btnClass: string;
}[] = [
  {
    rating: 1,
    label: "Again",
    hint: "Forgot — review soon",
    btnClass: "border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100",
  },
  {
    rating: 2,
    label: "Hard",
    hint: "Recalled with effort",
    btnClass: "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100",
  },
  {
    rating: 3,
    label: "Good",
    hint: "Recalled accurately",
    btnClass: "border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100",
  },
  {
    rating: 4,
    label: "Easy",
    hint: "Effortless recall",
    btnClass: "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100",
  },
];

export function FlashcardReviewSession({
  initialQueue,
  onFinish,
}: FlashcardReviewSessionProps) {
  const [queue] = useState<ApiFlashcard[]>(initialQueue);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [lastScheduledNote, setLastScheduledNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const current = queue[index];

  const handleRate = async (rating: 1 | 2 | 3 | 4) => {
    if (!current || isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await flashcardsApi.review(current.id, rating);
      setLastScheduledNote(
        `Scheduled next review for ${new Date(res.scheduled_due_at).toLocaleString()}`
      );
      setReviewedCount((c) => c + 1);
      setRevealed(false);
      setIndex((i) => i + 1);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save flashcard review."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!current) {
    return (
      <Card className="max-w-2xl mx-auto">
        <CardContent className="p-8 text-center space-y-4">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h2 className="text-xl font-bold text-slate-900">
            Review Session Complete
          </h2>
          <p className="text-sm text-slate-600">
            You completed {reviewedCount} FSRS spaced-repetition{" "}
            {reviewedCount === 1 ? "review" : "reviews"}.
            {lastScheduledNote ? ` (${lastScheduledNote})` : ""}
          </p>
          <Button onClick={onFinish}>Back to Flashcard Deck</Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Button
          variant="outline"
          size="sm"
          onClick={onFinish}
          icon={<ArrowLeft className="h-4 w-4" />}
        >
          Exit Session
        </Button>
        <span className="text-xs font-medium text-slate-500">
          Card {index + 1} of {queue.length}
        </span>
      </div>

      <ProgressBar value={index} max={queue.length} size="sm" showPercentage={false} />

      {lastScheduledNote && (
        <div className="text-xs text-slate-500 text-center">{lastScheduledNote}</div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800"
        >
          {error}
        </div>
      )}

      <Card className="border-indigo-200/80 shadow-sm">
        <CardContent className="p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {current.course_code && (
                <Badge variant="primary" size="sm">
                  {current.course_code}
                </Badge>
              )}
              <Badge variant="purple" size="sm">
                {current.topic}
              </Badge>
            </div>
            <Badge variant="neutral" size="sm">
              <Layers className="h-3 w-3" />
              {current.state_label} · {current.review_count} reviews
            </Badge>
          </div>

          <div className="py-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Prompt
            </div>
            <p className="text-lg font-semibold text-slate-900 leading-relaxed">
              {current.front_question}
            </p>
          </div>

          {!revealed ? (
            <div className="pt-2 flex justify-center">
              <Button
                size="lg"
                onClick={() => setRevealed(true)}
                icon={<Eye className="h-4 w-4" />}
              >
                Reveal Answer
              </Button>
            </div>
          ) : (
            <div className="space-y-6 border-t border-slate-100 pt-5">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                  Answer
                </div>
                <p className="text-sm text-slate-900 leading-relaxed whitespace-pre-wrap">
                  {current.back_answer}
                </p>
                {current.source_reference && (
                  <div className="text-[11px] text-emerald-800/80 pt-1">
                    Source: {current.source_reference}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Rate how well you recalled this concept (FSRS):</span>
                  <button
                    type="button"
                    onClick={() => setRevealed(false)}
                    className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-700 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Hide
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {FSRS_RATINGS.map((item) => (
                    <button
                      key={item.rating}
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => void handleRate(item.rating)}
                      className={`rounded-xl border p-3 text-left transition-colors cursor-pointer disabled:opacity-50 ${item.btnClass}`}
                    >
                      <div className="text-sm font-bold flex items-center justify-between">
                        {item.label}
                        {isSubmitting && <Loader2 className="h-3 w-3 animate-spin" />}
                      </div>
                      <div className="text-[11px] opacity-80 mt-0.5">{item.hint}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
