"use client";

import { useState } from "react";
import {
  Sparkles,
  FileText,
  Send,
  ShieldCheck,
  CheckCircle2,
  ChevronDown,
  Info,
} from "lucide-react";
import { sampleCourses } from "@/data/mock-academic-data";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

const starterPrompts = [
  {
    course: "CS 480",
    text: "Can you explain how multi-head attention calculates Query, Key, and Value matrices?",
  },
  {
    course: "MATH 302",
    text: "Walk me step-by-step through computing the eigenvalues of a 2x2 symmetric matrix.",
  },
  {
    course: "BIO 210",
    text: "What are the primary differences between Homologous Recombination and NHEJ in DNA repair?",
  },
  {
    course: "CS 350",
    text: "Why does the Priority Inversion problem occur and how does Priority Ceiling solve it?",
  },
];

export default function TutorPage() {
  const [selectedCourseId, setSelectedCourseId] = useState(sampleCourses[0].id);
  const [tutorMode, setTutorMode] = useState<"socratic" | "detailed" | "exam">("socratic");
  const [inputMessage, setInputMessage] = useState("");

  const activeCourse =
    sampleCourses.find((c) => c.id === selectedCourseId) || sampleCourses[0];

  return (
    <div className="flex flex-col h-[calc(100vh-8.5rem)] min-h-[580px] gap-4 pb-2">
      {/* Top Context Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200/90 rounded-xl p-3.5 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900">
                AI Academic Tutor
              </h2>
              <Badge variant="primary" size="sm">
                Document-Grounded RAG
              </Badge>
            </div>
            <p className="text-xs text-slate-500">
              Citing verified slides, syllabi, and lecture transcripts
            </p>
          </div>
        </div>

        {/* Course & Mode Selectors */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Course select */}
          <div className="relative">
            <select
              value={selectedCourseId}
              onChange={(e) => setSelectedCourseId(e.target.value)}
              className="appearance-none h-8.5 rounded-lg border border-slate-300 bg-white pl-3 pr-8 text-xs font-semibold text-slate-800 shadow-2xs hover:border-slate-400 focus:outline-hidden focus:ring-2 focus:ring-indigo-500 cursor-pointer"
            >
              {sampleCourses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code}: {c.title.split(":")[0]}
                </option>
              ))}
            </select>
            <ChevronDown className="absolute right-2.5 top-2.5 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
          </div>

          {/* Tutor Mode */}
          <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setTutorMode("socratic")}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                tutorMode === "socratic"
                  ? "bg-white text-indigo-700 shadow-xs font-semibold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Socratic
            </button>
            <button
              type="button"
              onClick={() => setTutorMode("detailed")}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                tutorMode === "detailed"
                  ? "bg-white text-indigo-700 shadow-xs font-semibold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Detailed
            </button>
            <button
              type="button"
              onClick={() => setTutorMode("exam")}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                tutorMode === "exam"
                  ? "bg-white text-indigo-700 shadow-xs font-semibold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Exam Prep
            </button>
          </div>
        </div>
      </div>

      {/* Main Workspace Layout (Sidebar + Chat Area) */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 flex-1 min-h-0">
        {/* Left Grounding Sources Panel (1 col) */}
        <div className="hidden lg:flex flex-col rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs overflow-y-auto">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <FileText className="h-4 w-4 text-indigo-600" />
              <span>Grounding Sources</span>
            </div>
            <Badge variant="primary" size="sm">
              {activeCourse.documentCount} Indexed
            </Badge>
          </div>

          <p className="text-[11px] text-slate-500 mt-2 mb-3 leading-relaxed">
            The tutor queries vectors extracted from these course files:
          </p>

          <div className="space-y-2 flex-1 overflow-y-auto pr-1">
            {activeCourse.topics.map((topic) => (
              <div
                key={topic.id}
                className="flex items-start gap-2 p-2 rounded-lg bg-slate-50 border border-slate-100 text-xs"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <span className="font-medium text-slate-800 line-clamp-2">
                    {topic.name}
                  </span>
                  <span className="text-[10px] text-slate-400 block mt-0.5">
                    Docling • Verified Chunk
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              <span>Hallucination guard enabled</span>
            </div>
          </div>
        </div>

        {/* Right Chat & Workspace Area (3 cols) */}
        <div className="lg:col-span-3 flex flex-col rounded-xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
          {/* Conversation viewport / Initial Empty State */}
          <div className="flex-1 overflow-y-auto p-6 flex flex-col justify-center items-center">
            <div className="max-w-xl text-center space-y-4">
              <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 ring-8 ring-indigo-50/50">
                <Sparkles className="h-7 w-7" />
              </div>

              <div className="space-y-2">
                <h3 className="text-lg font-bold text-slate-900 tracking-tight">
                  Ready to study {activeCourse.code}: {activeCourse.title}
                </h3>
                <p className="text-sm text-slate-500 leading-relaxed">
                  Ask conceptual questions, request derivation walkthroughs, or quiz your recall. EduMind AI grounds every answer in your course slides and textbook chapters.
                </p>
              </div>

              {/* Notice callout: Honest API connection explanation */}
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-200/80 bg-amber-50/70 p-3 text-left text-xs text-amber-900">
                <Info className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-amber-950">
                    Milestone 0 Preview Mode:
                  </span>{" "}
                  The UI shell is fully assembled. Actual streaming answers will connect to the FastAPI Gemini RAG endpoint (<code className="font-mono text-indigo-800 font-medium">/api/v1/tutor/chat</code>) in Milestone 1.
                </div>
              </div>

              {/* Starter Prompt Cards */}
              <div className="space-y-2 pt-2 text-left">
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">
                  Click a starter query to populate:
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {starterPrompts.map((prompt, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setInputMessage(prompt.text)}
                      className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 hover:bg-indigo-50/50 hover:border-indigo-200 text-left transition-colors cursor-pointer group"
                    >
                      <Badge variant="primary" size="sm" className="mb-1.5">
                        {prompt.course}
                      </Badge>
                      <p className="text-xs text-slate-700 font-medium line-clamp-2 leading-relaxed group-hover:text-indigo-900">
                        {prompt.text}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Chat Input Bar */}
          <div className="border-t border-slate-200 p-4 bg-slate-50/70">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={inputMessage}
                onChange={(e) => setInputMessage(e.target.value)}
                placeholder={`Ask a question grounded in ${activeCourse.code}...`}
                className="flex-1 h-10 rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />

              <Button
                variant="primary"
                size="md"
                disabled={!inputMessage.trim()}
                icon={<Send className="h-4 w-4" />}
                title={
                  inputMessage.trim()
                    ? "Send to Gemini RAG pipeline (Connects in Milestone 1)"
                    : "Enter a question first"
                }
              >
                Send
              </Button>
            </div>

            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400 px-1">
              <span>Press Enter to ask • Mode: {tutorMode}</span>
              <span>Grounded via Docling & pgvector</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
