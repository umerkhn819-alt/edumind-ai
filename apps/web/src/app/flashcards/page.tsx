"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BookOpen,
  Edit3,
  Layers,
  Loader2,
  Play,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { coursesApi, flashcardsApi } from "@/lib/api-client";
import type { ApiCourse, ApiFlashcard } from "@/types/api";
import { FlashcardReviewSession } from "@/components/flashcards/flashcard-review-session";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export default function FlashcardsPage() {
  const [courses, setCourses] = useState<ApiCourse[]>([]);
  const [cards, setCards] = useState<ApiFlashcard[]>([]);
  const [dueCount, setDueCount] = useState(0);
  const [courseFilter, setCourseFilter] = useState(() => {
    if (typeof window !== "undefined") {
      return new URLSearchParams(window.location.search).get("course_id") || "";
    }
    return "";
  });
  const [dueOnly, setDueOnly] = useState(() => {
    if (typeof window !== "undefined") {
      return new URLSearchParams(window.location.search).get("due_only") === "true";
    }
    return false;
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [reviewQueue, setReviewQueue] = useState<ApiFlashcard[] | null>(null);
  const [showAiForm, setShowAiForm] = useState(false);
  const [showManualForm, setShowManualForm] = useState(false);
  const [editingCard, setEditingCard] = useState<ApiFlashcard | null>(null);

  // AI form state
  const [aiCourseId, setAiCourseId] = useState("");
  const [aiTopic, setAiTopic] = useState("");
  const [aiCount, setAiCount] = useState(5);
  const [isGenerating, setIsGenerating] = useState(false);

  // Manual / edit form state
  const [manualCourseId, setManualCourseId] = useState("");
  const [manualTopic, setManualTopic] = useState("");
  const [manualFront, setManualFront] = useState("");
  const [manualBack, setManualBack] = useState("");
  const [manualSource, setManualSource] = useState("");
  const [isSavingManual, setIsSavingManual] = useState(false);

  const loadData = useCallback(async (cid?: string, onlyDue?: boolean) => {
    setIsLoading(true);
    setError(null);
    try {
      const [courseList, fcRes] = await Promise.all([
        coursesApi.list(),
        flashcardsApi.list({
          courseId: cid || undefined,
          dueOnly: Boolean(onlyDue),
        }),
      ]);
      setCourses(courseList);
      setCards(fcRes.items);
      setDueCount(fcRes.due_count);
      if (courseList[0]) {
        setAiCourseId((prev) => prev || courseList[0].id);
        setManualCourseId((prev) => prev || courseList[0].id);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load flashcards."
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      coursesApi.list(),
      flashcardsApi.list({
        courseId: courseFilter || undefined,
        dueOnly,
      }),
    ])
      .then(([courseList, fcRes]) => {
        if (!active) return;
        setCourses(courseList);
        setCards(fcRes.items);
        setDueCount(fcRes.due_count);
        if (courseList[0]) {
          setAiCourseId((prev) => prev || courseList[0].id);
          setManualCourseId((prev) => prev || courseList[0].id);
        }
        setError(null);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to load flashcards."
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [courseFilter, dueOnly]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiCourseId) return;
    setIsGenerating(true);
    setError(null);
    try {
      await flashcardsApi.generate({
        course_id: aiCourseId,
        topic: aiTopic.trim() || null,
        count: aiCount,
      });
      setShowAiForm(false);
      setAiTopic("");
      await loadData(courseFilter || undefined, dueOnly);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to generate flashcards from course materials."
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const openEditModal = (card: ApiFlashcard) => {
    setEditingCard(card);
    setManualCourseId(card.course_id);
    setManualTopic(card.topic);
    setManualFront(card.front_question);
    setManualBack(card.back_answer);
    setManualSource(card.source_reference || "");
    setShowManualForm(true);
    setShowAiForm(false);
  };

  const openCreateModal = () => {
    setEditingCard(null);
    setManualCourseId(courseFilter || courses[0]?.id || "");
    setManualTopic("");
    setManualFront("");
    setManualBack("");
    setManualSource("");
    setShowManualForm(true);
    setShowAiForm(false);
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingManual(true);
    setError(null);
    try {
      if (editingCard) {
        await flashcardsApi.update(editingCard.id, {
          topic: manualTopic.trim(),
          front_question: manualFront.trim(),
          back_answer: manualBack.trim(),
          source_reference: manualSource.trim() || null,
        });
      } else {
        await flashcardsApi.create({
          course_id: manualCourseId,
          topic: manualTopic.trim(),
          front_question: manualFront.trim(),
          back_answer: manualBack.trim(),
          source_reference: manualSource.trim() || null,
        });
      }
      setShowManualForm(false);
      setEditingCard(null);
      await loadData(courseFilter || undefined, dueOnly);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save flashcard."
      );
    } finally {
      setIsSavingManual(false);
    }
  };

  const handleDeleteCard = async (id: string) => {
    setError(null);
    try {
      await flashcardsApi.delete(id);
      await loadData(courseFilter || undefined, dueOnly);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to delete flashcard."
      );
    }
  };

  const startDueSession = async () => {
    const dueCards = cards.filter((c) => c.is_due);
    if (dueCards.length > 0) {
      setReviewQueue(dueCards);
      return;
    }
    try {
      const dueRes = await flashcardsApi.list({
        courseId: courseFilter || undefined,
        dueOnly: true,
      });
      if (dueRes.items.length > 0) {
        setReviewQueue(dueRes.items);
      }
    } catch {
      // ignore
    }
  };

  if (reviewQueue !== null) {
    return (
      <div className="pb-10">
        <FlashcardReviewSession
          initialQueue={reviewQueue}
          onFinish={() => {
            setReviewQueue(null);
            void loadData(courseFilter || undefined, dueOnly);
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Flashcards & Spaced Repetition
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Review course concepts scheduled by FSRS memory intervals or generate new cards from your study materials.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {courses.length > 0 && (
            <>
              <Button
                variant="outline"
                onClick={openCreateModal}
                icon={<Plus className="h-4 w-4" />}
              >
                Add Card
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setShowAiForm((v) => !v);
                  setShowManualForm(false);
                }}
                icon={<Sparkles className="h-4 w-4 text-indigo-600" />}
              >
                AI Generate
              </Button>
              <Button
                disabled={dueCount === 0}
                onClick={() => void startDueSession()}
                icon={<Play className="h-4 w-4" />}
              >
                Review Due ({dueCount})
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Filters & Summary Strip */}
      {courses.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Filter flashcards by course"
              value={courseFilter}
              onChange={(e) => {
                const cid = e.target.value;
                setCourseFilter(cid);
                void loadData(cid || undefined, dueOnly);
              }}
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800"
            >
              <option value="">All Courses</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.title}
                </option>
              ))}
            </select>

            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={dueOnly}
                onChange={(e) => {
                  const next = e.target.checked;
                  setDueOnly(next);
                  void loadData(courseFilter || undefined, next);
                }}
              />
              Show Due for Review Only
            </label>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-600">
            <span>
              <strong>{cards.length}</strong> shown
            </span>
            <span>·</span>
            <span className="text-indigo-700 font-semibold">
              {dueCount} due now
            </span>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* AI Flashcard Generator Form */}
      {showAiForm && (
        <Card className="border-indigo-200">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-indigo-600" />
              Generate Grounded Flashcards
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-0">
            <form
              onSubmit={handleGenerate}
              className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Course
                </label>
                <select
                  value={aiCourseId}
                  onChange={(e) => setAiCourseId(e.target.value)}
                  className="w-full h-9.5 rounded-lg border border-slate-300 bg-white px-3 text-sm"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Topic (Optional)
                </label>
                <input
                  type="text"
                  value={aiTopic}
                  onChange={(e) => setAiTopic(e.target.value)}
                  placeholder="e.g., Virtual memory, Consensus"
                  className="w-full h-9.5 rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Number of Cards (1-15)
                </label>
                <input
                  type="number"
                  min={1}
                  max={15}
                  value={aiCount}
                  onChange={(e) =>
                    setAiCount(Math.max(1, Math.min(15, Number(e.target.value) || 5)))
                  }
                  className="w-full h-9.5 rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>
              <div className="flex gap-2">
                <Button
                  type="submit"
                  disabled={isGenerating}
                  icon={
                    isGenerating ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Sparkles className="h-4 w-4" />
                    )
                  }
                >
                  {isGenerating ? "Generating..." : "Generate"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setShowAiForm(false)}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Manual Create / Edit Form */}
      {showManualForm && (
        <Card className="border-slate-300">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              {editingCard ? "Edit Flashcard" : "Create Manual Flashcard"}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-0">
            <form onSubmit={handleSaveManual} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {!editingCard && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Course
                    </label>
                    <select
                      value={manualCourseId}
                      onChange={(e) => setManualCourseId(e.target.value)}
                      className="w-full h-9.5 rounded-lg border border-slate-300 bg-white px-3 text-sm"
                    >
                      {courses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.code} — {c.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Topic
                  </label>
                  <input
                    required
                    type="text"
                    value={manualTopic}
                    onChange={(e) => setManualTopic(e.target.value)}
                    placeholder="e.g., Quorum Consensus"
                    className="w-full h-9.5 rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Source Reference (Optional)
                  </label>
                  <input
                    type="text"
                    value={manualSource}
                    onChange={(e) => setManualSource(e.target.value)}
                    placeholder="e.g., Lecture 4, Page 12"
                    className="w-full h-9.5 rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Front (Question / Concept)
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={manualFront}
                    onChange={(e) => setManualFront(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 p-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Back (Answer / Explanation)
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={manualBack}
                    onChange={(e) => setManualBack(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 p-2.5 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setShowManualForm(false);
                    setEditingCard(null);
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={isSavingManual}>
                  {isSavingManual ? "Saving..." : editingCard ? "Save Changes" : "Create Card"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Deck Listing */}
      {isLoading ? (
        <div className="flex items-center justify-center py-16 text-slate-500 gap-2 text-sm">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading flashcards...
        </div>
      ) : courses.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No courses available"
          description="Create or enroll in a course first to organize your spaced-repetition decks."
          action={
            <Link href="/courses">
              <Button>Go to My Courses</Button>
            </Link>
          }
        />
      ) : cards.length === 0 ? (
        <EmptyState
          icon={Layers}
          title={dueOnly ? "No flashcards due right now" : "No flashcards yet"}
          description={
            dueOnly
              ? "All scheduled FSRS reviews are caught up. Uncheck the due filter to inspect your full deck."
              : "Generate AI flashcards grounded in your documents or create cards manually."
          }
          action={
            !dueOnly ? (
              <Button
                onClick={() => setShowAiForm(true)}
                icon={<Sparkles className="h-4 w-4" />}
              >
                Generate AI Flashcards
              </Button>
            ) : (
              <Button
                variant="outline"
                onClick={() => {
                  setDueOnly(false);
                  void loadData(courseFilter || undefined, false);
                }}
              >
                Show All Cards
              </Button>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {cards.map((card) => (
            <Card key={card.id} className="flex flex-col justify-between">
              <CardContent className="p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {card.course_code && (
                      <Badge variant="primary" size="sm">
                        {card.course_code}
                      </Badge>
                    )}
                    <Badge variant="purple" size="sm">
                      {card.topic}
                    </Badge>
                  </div>
                  <Badge variant={card.is_due ? "warning" : "success"} size="sm">
                    {card.is_due ? "Due Now" : card.state_label}
                  </Badge>
                </div>

                <div className="space-y-1.5">
                  <div className="text-sm font-semibold text-slate-900 line-clamp-3">
                    {card.front_question}
                  </div>
                  <div className="text-xs text-slate-600 bg-slate-50 border border-slate-100 rounded-lg p-2.5 line-clamp-3">
                    {card.back_answer}
                  </div>
                </div>

                {card.source_reference && (
                  <div className="text-[11px] text-slate-400">
                    Source: {card.source_reference}
                  </div>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                  <span>
                    {card.review_count} reviews · Next{" "}
                    {new Date(card.due_at).toLocaleDateString()}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(card)}
                      aria-label={`Edit card ${card.topic}`}
                      className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteCard(card.id)}
                      aria-label={`Delete card ${card.topic}`}
                      className="p-1.5 rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
