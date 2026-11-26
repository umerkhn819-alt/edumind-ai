"use client";

import {
  Clock,
  Target,
  Flame,
  Award,
  AlertTriangle,
  CheckCircle2,
} from "lucide-react";
import {
  sampleCourses,
  sampleWeeklyMetrics,
} from "@/data/mock-academic-data";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Badge } from "@/components/ui/badge";

const knowledgeGaps = [
  {
    course: "MATH 302",
    topic: "Singular Value Decomposition (SVD)",
    urgency: "High",
    reason: "Exam scheduled in 3 days; diagnostic quiz score: 65%",
  },
  {
    course: "CS 480",
    topic: "Transformer Positional Encodings",
    urgency: "Medium",
    reason: "Last reviewed 6 days ago; low recall confidence",
  },
  {
    course: "CS 350",
    topic: "Multi-level Feedback Queue Scheduling",
    urgency: "Low",
    reason: "Scheduled for review before Finals week",
  },
];

export default function ProgressPage() {
  const totalWeeklyHours = sampleWeeklyMetrics.reduce(
    (acc, m) => acc + m.hours,
    0
  );

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 mb-1">
          <h1 className="text-xl md:text-2xl font-bold tracking-tight text-slate-900">
            Learning Progress & Analytics
          </h1>
          <Badge variant="success" size="sm">
            84% Overall Retention
          </Badge>
        </div>
        <p className="text-xs md:text-sm text-slate-500">
          Continuous tracking of concept retention, study volume, and exam readiness.
        </p>
      </div>

      {/* Top 4 Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Total Study Time
            </span>
            <Clock className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900">
            {totalWeeklyHours.toFixed(1)} hrs
          </div>
          <div className="text-xs text-emerald-600 font-medium mt-1">
            +14% vs previous week
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Current Streak
            </span>
            <Flame className="h-4 w-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900">7 Days</div>
          <div className="text-xs text-slate-400 font-medium mt-1">
            Personal best: 14 days
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Diagnostic Mastery
            </span>
            <Target className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900">83.8%</div>
          <div className="text-xs text-emerald-600 font-medium mt-1">
            Across 4 completed quizzes
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Target Term GPA
            </span>
            <Award className="h-4 w-4 text-purple-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900">3.85 / 4.0</div>
          <div className="text-xs text-slate-400 font-medium mt-1">
            On track based on current scores
          </div>
        </div>
      </div>

      {/* Course Mastery In-Depth Grid */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider">
          Topic-by-Topic Mastery Breakdown
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sampleCourses.map((course) => (
            <div
              key={course.id}
              className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-4"
            >
              <div className="flex items-start justify-between">
                <div>
                  <Badge variant="default" size="sm" className="mb-1">
                    {course.code}
                  </Badge>
                  <h4 className="text-sm font-bold text-slate-900">
                    {course.title}
                  </h4>
                </div>
                <span className="text-lg font-bold text-indigo-600">
                  {course.progressPercent}%
                </span>
              </div>

              <ProgressBar
                value={course.progressPercent}
                showPercentage={false}
                variant="primary"
                size="sm"
              />

              <div className="space-y-2 pt-2 border-t border-slate-100">
                {course.topics.map((topic) => (
                  <div
                    key={topic.id}
                    className="flex items-center justify-between text-xs"
                  >
                    <span className="text-slate-700 flex items-center gap-1.5">
                      {topic.completed ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <span className="h-3.5 w-3.5 rounded-full border border-slate-300 inline-block shrink-0" />
                      )}
                      {topic.name}
                    </span>
                    <span
                      className={`font-semibold ${
                        topic.completed ? "text-emerald-700" : "text-amber-700"
                      }`}
                    >
                      {topic.completed ? "Mastered" : "Needs Review"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Knowledge Gaps & Priority Focus */}
      <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-3">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-600" />
          <h3 className="text-sm font-semibold text-slate-900">
            Identified Knowledge Gaps & Exam Recommendations
          </h3>
        </div>
        <p className="text-xs text-slate-500">
          Topics flagged by low quiz accuracy or spaced-repetition decay algorithms.
        </p>

        <div className="divide-y divide-slate-100">
          {knowledgeGaps.map((gap, i) => (
            <div
              key={i}
              className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div>
                <div className="flex items-center gap-2">
                  <Badge variant="default" size="sm">
                    {gap.course}
                  </Badge>
                  <span className="text-sm font-semibold text-slate-900">
                    {gap.topic}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">{gap.reason}</p>
              </div>

              <Badge
                variant={
                  gap.urgency === "High"
                    ? "warning"
                    : gap.urgency === "Medium"
                    ? "info"
                    : "default"
                }
                size="md"
              >
                {gap.urgency} Urgency
              </Badge>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
