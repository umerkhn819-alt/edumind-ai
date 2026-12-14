import Link from "next/link";
import { Sparkles, BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";

interface WelcomeBannerProps {
  studentName: string;
  term: string;
  nextMilestone: string;
  subtitle?: string;
}

export function WelcomeBanner({
  studentName,
  term,
  nextMilestone,
  subtitle = "Your study materials and course notes are indexed. You have an upcoming Linear Algebra exam in 3 days. Ready to review?",
}: WelcomeBannerProps) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-indigo-100 bg-linear-to-r from-slate-900 via-indigo-950 to-slate-900 p-6 md:p-8 text-white shadow-sm">
      {/* Subtle academic background pattern */}
      <div className="absolute -right-8 -top-8 h-64 w-64 rounded-full bg-indigo-500/10 blur-3xl pointer-events-none" />
      <div className="absolute right-1/4 -bottom-12 h-48 w-48 rounded-full bg-purple-500/10 blur-2xl pointer-events-none" />

      <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="max-w-2xl space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-500/20 px-3 py-1 text-xs font-medium text-indigo-200 backdrop-blur-xs">
            <span className="flex h-1.5 w-1.5 rounded-full bg-indigo-400 animate-pulse" />
            <span>{term}</span>
            <span className="text-indigo-300">•</span>
            <span>{nextMilestone}</span>
          </div>

          <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-white">
            Welcome back, {studentName}
          </h1>

          <p className="text-sm md:text-base text-slate-300 leading-relaxed">
            {subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <Link href="/tutor">
            <Button
              variant="primary"
              size="md"
              icon={<Sparkles className="h-4 w-4 text-indigo-200" />}
              className="bg-indigo-500 hover:bg-indigo-600 text-white shadow-md shadow-indigo-950/30"
            >
              Ask AI Tutor
            </Button>
          </Link>
          <Link href="/courses">
            <Button
              variant="outline"
              size="md"
              icon={<BookOpen className="h-4 w-4 text-slate-300" />}
              className="border-slate-700 bg-slate-800/60 text-slate-200 hover:bg-slate-800 hover:text-white"
            >
              View Courses
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
