"use client";

import { useState } from "react";
import {
  Calendar,
  Sparkles,
  AlertCircle,
} from "lucide-react";
import { sampleCourses } from "@/data/mock-academic-data";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ProgressBar } from "@/components/ui/progress-bar";

interface QuizHistoryItem {
  id: string;
  title: string;
  courseCode: string;
  scorePercent: number;
  questionsTotal: number;
  questionsCorrect: number;
  dateCompleted: string;
}

const mockQuizHistory: QuizHistoryItem[] = [
  {
    id: "quiz-1",
    title: "DNA Repair Pathways & Mutagenesis",
    courseCode: "BIO 210",
    scorePercent: 92,
    questionsTotal: 13,
    questionsCorrect: 12,
    dateCompleted: "Yesterday",
  },
  {
    id: "quiz-2",
    title: "Eigenvalues & Matrix Diagonalization",
    courseCode: "MATH 302",
    scorePercent: 78,
    questionsTotal: 10,
    questionsCorrect: 8,
    dateCompleted: "Nov 14, 2026",
  },
  {
    id: "quiz-3",
    title: "Gradient Descent & Backprop Verification",
    courseCode: "CS 480",
    scorePercent: 85,
    questionsTotal: 20,
    questionsCorrect: 17,
    dateCompleted: "Nov 11, 2026",
  },
  {
    id: "quiz-4",
    title: "Process Synchronization & Semaphore Mechanics",
    courseCode: "CS 350",
    scorePercent: 80,
    questionsTotal: 15,
    questionsCorrect: 12,
    dateCompleted: "Nov 08, 2026",
  },
];

export default function ExamsPage() {
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState(sampleCourses[0].code);

  return (
    <div className="space-y-6 pb-12">
      {/* Header and Quick Generate */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl md:text-2xl font-bold tracking-tight text-slate-900">
              Exams & Diagnostic Quizzes
            </h1>
            <Badge variant="warning" size="sm">
              MATH 302 Midterm in 3 days
            </Badge>
          </div>
          <p className="text-xs md:text-sm text-slate-500">
            Simulate realistic exam scenarios generated directly from course readings and syllabi.
          </p>
        </div>

        <Button
          variant="primary"
          size="md"
          icon={<Sparkles className="h-4 w-4" />}
          onClick={() => setShowGenerateModal(true)}
        >
          Generate Practice Test
        </Button>
      </div>

      {/* Upcoming Formal Exams Grid */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider">
          Upcoming Scheduled Exams
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-amber-200/90 bg-linear-to-br from-amber-50/60 to-white p-5 shadow-xs">
            <div className="flex items-start justify-between gap-2 mb-2">
              <Badge variant="warning" size="md">
                MATH 302
              </Badge>
              <span className="flex items-center gap-1 text-xs font-semibold text-amber-800">
                <AlertCircle className="h-3.5 w-3.5 text-amber-600" />
                In 3 Days
              </span>
            </div>

            <h4 className="text-base font-bold text-slate-900">
              Exam 2: Eigenvalues, SVD & Projections
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Dr. Robert Vance • Covers Chapters 5 through 7
            </p>

            <div className="mt-4 pt-3 border-t border-amber-100/80">
              <ProgressBar
                value={76}
                label="Course Readiness Score"
                variant="amber"
                size="sm"
              />
            </div>
          </div>

          <div className="rounded-xl border border-indigo-200/90 bg-linear-to-br from-indigo-50/60 to-white p-5 shadow-xs">
            <div className="flex items-start justify-between gap-2 mb-2">
              <Badge variant="primary" size="md">
                CS 480
              </Badge>
              <span className="flex items-center gap-1 text-xs font-semibold text-indigo-700">
                <Calendar className="h-3.5 w-3.5 text-indigo-600" />
                Nov 24, 2026
              </span>
            </div>

            <h4 className="text-base font-bold text-slate-900">
              Midterm: Deep Architectures & Optimization
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Prof. Sarah Jenkins • Transformers & Convolutional Networks
            </p>

            <div className="mt-4 pt-3 border-t border-indigo-100/80">
              <ProgressBar
                value={88}
                label="Course Readiness Score"
                variant="primary"
                size="sm"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Quiz History Table */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider">
            Completed Diagnostic Quizzes
          </h3>
          <span className="text-xs text-slate-500">
            Average Score: 83.8%
          </span>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-4">Quiz Title</th>
                  <th className="py-3 px-4">Course</th>
                  <th className="py-3 px-4">Score</th>
                  <th className="py-3 px-4">Correct / Total</th>
                  <th className="py-3 px-4">Completed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {mockQuizHistory.map((quiz) => (
                  <tr
                    key={quiz.id}
                    className="hover:bg-slate-50/70 transition-colors"
                  >
                    <td className="py-3.5 px-4 font-semibold text-slate-900">
                      {quiz.title}
                    </td>
                    <td className="py-3.5 px-4">
                      <Badge variant="default" size="sm">
                        {quiz.courseCode}
                      </Badge>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`font-bold ${
                          quiz.scorePercent >= 85
                            ? "text-emerald-600"
                            : "text-indigo-600"
                        }`}
                      >
                        {quiz.scorePercent}%
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-slate-500">
                      {quiz.questionsCorrect} of {quiz.questionsTotal}
                    </td>
                    <td className="py-3.5 px-4 text-slate-400">
                      {quiz.dateCompleted}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Practice Test Generator Modal */}
      {showGenerateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Sparkles className="h-6 w-6" />
            </div>

            <div>
              <h3 className="text-lg font-semibold text-slate-900">
                Generate Grounded Exam Simulation
              </h3>
              <p className="text-sm text-slate-500 mt-1 leading-relaxed">
                EduMind AI constructs multiple-choice, free-response, and conceptual questions sampled from your parsed course materials.
              </p>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Target Course
                </label>
                <select
                  value={selectedCourse}
                  onChange={(e) => setSelectedCourse(e.target.value)}
                  className="w-full h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-800"
                >
                  {sampleCourses.map((c) => (
                    <option key={c.id} value={c.code}>
                      {c.code} - {c.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="rounded-lg bg-indigo-50 border border-indigo-100 p-3 text-xs text-indigo-900">
                <span className="font-semibold">Gemini API RAG Pipeline:</span> In Milestone 1, this will query <code className="font-mono text-indigo-800">POST /api/v1/exams/generate</code> to synthesize balanced question sets with verifiable answer keys.
              </div>
            </div>

            <div className="flex justify-end pt-2 gap-2">
              <Button
                variant="outline"
                size="md"
                onClick={() => setShowGenerateModal(false)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="md"
                onClick={() => setShowGenerateModal(false)}
              >
                Acknowledge Preview
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
