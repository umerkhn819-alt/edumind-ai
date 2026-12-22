"use client";

import { useEffect, useState } from "react";
import { FileText, Loader2, Sparkles, AlertCircle } from "lucide-react";
import { assessmentsApi, documentsApi } from "@/lib/api-client";
import type {
  ApiAssessmentDetail,
  ApiCourse,
  ApiDocument,
  AssessmentMode,
  DifficultyLevel,
  QuestionType,
} from "@/types/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface AssessmentConfiguratorProps {
  courses: ApiCourse[];
  initialCourseId?: string;
  onGenerated: (assessment: ApiAssessmentDetail) => void;
  onCancel?: () => void;
}

const QUESTION_TYPE_OPTIONS: { value: QuestionType; label: string; desc: string }[] = [
  { value: "mcq", label: "Multiple Choice", desc: "4 options, auto-graded" },
  { value: "true_false", label: "True / False", desc: "Binary concept check" },
  { value: "short_answer", label: "Short Answer", desc: "Rubric-evaluated response" },
  { value: "conceptual", label: "Conceptual", desc: "Why / how reasoning" },
  { value: "scenario", label: "Scenario-Based", desc: "Applied problem solving" },
];

export function AssessmentConfigurator({
  courses,
  initialCourseId,
  onGenerated,
  onCancel,
}: AssessmentConfiguratorProps) {
  const [courseId, setCourseId] = useState(
    initialCourseId || (courses[0]?.id ?? "")
  );
  const [courseDocs, setCourseDocs] = useState<ApiDocument[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);

  const [title, setTitle] = useState("");
  const [topic, setTopic] = useState("");
  const [difficulty, setDifficulty] = useState<DifficultyLevel>("medium");
  const [assessmentMode, setAssessmentMode] = useState<AssessmentMode>("practice");
  const [questionCount, setQuestionCount] = useState<number>(5);
  const [questionTypes, setQuestionTypes] = useState<QuestionType[]>([
    "mcq",
    "true_false",
    "short_answer",
  ]);
  const [useTimer, setUseTimer] = useState<boolean>(true);
  const [timeLimitMinutes, setTimeLimitMinutes] = useState<number>(15);

  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveCourseId = courseId || courses[0]?.id || "";

  useEffect(() => {
    if (!effectiveCourseId) {
      return;
    }
    let active = true;
    documentsApi
      .listByCourse(effectiveCourseId, {
        processingStatus: "COMPLETED",
        limit: 50,
        offset: 0,
      })
      .then((res) => {
        if (active) {
          setCourseDocs(
            res.items.filter((d) => d.processing_status === "COMPLETED")
          );
        }
      })
      .catch(() => {
        if (active) setCourseDocs([]);
      })
      .finally(() => {
        if (active) setDocsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [effectiveCourseId]);

  const toggleType = (qt: QuestionType) => {
    setQuestionTypes((prev) =>
      prev.includes(qt) ? prev.filter((item) => item !== qt) : [...prev, qt]
    );
  };

  const toggleDoc = (docId: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveCourseId) {
      setError("Please select a course first.");
      return;
    }
    if (questionTypes.length === 0) {
      setError("Select at least one question type.");
      return;
    }
    setError(null);
    setIsGenerating(true);

    try {
      const effectiveTimed =
        assessmentMode === "timed_exam" ? true : useTimer;
      const created = await assessmentsApi.generate({
        course_id: effectiveCourseId,
        title: title.trim() || null,
        document_ids: selectedDocIds.length > 0 ? selectedDocIds : null,
        topic: topic.trim() || null,
        difficulty,
        question_count: questionCount,
        question_types: questionTypes,
        time_limit_minutes: effectiveTimed ? timeLimitMinutes : null,
        assessment_mode: assessmentMode,
      });
      onGenerated(created);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to generate assessment from course materials."
      );
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <Card className="border-indigo-200/80 shadow-sm">
      <CardHeader className="border-b border-slate-100">
        <div className="flex items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-indigo-600" />
              Create Practice Assessment
            </CardTitle>
            <CardDescription className="mt-1">
              Questions are created from your ready course materials and link back to the original pages and slides.
            </CardDescription>
          </div>
          {onCancel && (
            <Button variant="ghost" size="sm" onClick={onCancel} disabled={isGenerating}>
              Cancel
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="p-6">
        <form onSubmit={handleSubmit} className="space-y-6">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="exam-course"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5"
              >
                Course
              </label>
              <select
                id="exam-course"
                value={effectiveCourseId}
                onChange={(e) => {
                  setCourseId(e.target.value);
                  setSelectedDocIds([]);
                  setDocsLoading(true);
                }}
                className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="exam-topic"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5"
              >
                Focus Topic (Optional)
              </label>
              <input
                id="exam-topic"
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g., Raft consensus, Eigenvalues, Cache coherency"
                className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          {/* Document Scope */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                Source Materials ({selectedDocIds.length === 0 ? "All ready materials" : `${selectedDocIds.length} selected`})
              </span>
              {selectedDocIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedDocIds([])}
                  className="text-xs font-medium text-indigo-600 hover:text-indigo-700 cursor-pointer"
                >
                  Clear filter
                </button>
              )}
            </div>
            {docsLoading ? (
              <p className="text-xs text-slate-500 py-2">Loading course materials...</p>
            ) : courseDocs.length === 0 ? (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                No ready materials found for this course yet. Upload PDF, PowerPoint, or Word files in Study Library first.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {courseDocs.map((doc) => {
                  const active = selectedDocIds.includes(doc.id);
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => toggleDoc(doc.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? "border-indigo-500 bg-indigo-50 text-indigo-900"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      <FileText className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate max-w-[200px]">{doc.filename}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Mode, Difficulty, Question Count, Timer */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label
                htmlFor="exam-mode"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5"
              >
                Assessment Mode
              </label>
              <select
                id="exam-mode"
                value={assessmentMode}
                onChange={(e) => {
                  const mode = e.target.value as AssessmentMode;
                  setAssessmentMode(mode);
                  if (mode === "timed_exam") setUseTimer(true);
                }}
                className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="practice">Practice Quiz</option>
                <option value="timed_exam">Timed Exam</option>
                <option value="diagnostic">Topic Diagnostic</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="exam-difficulty"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5"
              >
                Difficulty
              </label>
              <select
                id="exam-difficulty"
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
                className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
                <option value="mixed">Mixed Progression</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="exam-count"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5"
              >
                Questions ({questionCount})
              </label>
              <input
                id="exam-count"
                type="number"
                min={1}
                max={20}
                value={questionCount}
                onChange={(e) =>
                  setQuestionCount(
                    Math.max(1, Math.min(20, Number(e.target.value) || 5))
                  )
                }
                className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="exam-timer"
                  className="text-xs font-semibold uppercase tracking-wider text-slate-600"
                >
                  Time Limit (Min)
                </label>
                {assessmentMode !== "timed_exam" && (
                  <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useTimer}
                      onChange={(e) => setUseTimer(e.target.checked)}
                    />
                    Timed
                  </label>
                )}
              </div>
              <input
                id="exam-timer"
                type="number"
                min={1}
                max={180}
                disabled={!useTimer && assessmentMode !== "timed_exam"}
                value={timeLimitMinutes}
                onChange={(e) =>
                  setTimeLimitMinutes(
                    Math.max(1, Math.min(180, Number(e.target.value) || 15))
                  )
                }
                className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          {/* Question Types */}
          <div>
            <span className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2">
              Question Formats
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {QUESTION_TYPE_OPTIONS.map((opt) => {
                const checked = questionTypes.includes(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => toggleType(opt.value)}
                    aria-pressed={checked}
                    className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                      checked
                        ? "border-indigo-500 bg-indigo-50/70 text-indigo-950"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <div className="text-xs font-semibold">{opt.label}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
            <div>
              <label
                htmlFor="exam-title"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5"
              >
                Custom Assessment Title (Optional)
              </label>
              <input
                id="exam-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Auto-named from course & topic if blank"
                className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex justify-end">
              <Button
                type="submit"
                size="lg"
                disabled={isGenerating || courseDocs.length === 0}
                icon={
                  isGenerating ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )
                }
              >
                {isGenerating ? "Generating Assessment..." : "Generate Assessment"}
              </Button>
            </div>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
