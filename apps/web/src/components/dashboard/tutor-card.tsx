import Link from "next/link";
import { Sparkles, ArrowRight, MessageSquare, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";

const sampleQuestions = [
  "Explain Backpropagation in simple terms using our CS 480 slides",
  "Generate a 5-question quiz on Eigenvalues & SVD for MATH 302",
  "Summarize key mechanisms of CRISPR-Cas9 from BIO 210 notes",
];

export function TutorLauncherCard() {
  return (
    <div className="rounded-xl border border-indigo-200/90 bg-linear-to-br from-indigo-50/70 via-white to-purple-50/50 p-6 shadow-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h4 className="text-base font-semibold text-slate-900">
              Study Assistant
            </h4>
            <div className="flex items-center gap-1.5 text-xs text-indigo-700 font-medium">
              <ShieldCheck className="h-3.5 w-3.5 text-indigo-600" />
              <span>Answers backed by your uploaded course materials</span>
            </div>
          </div>
        </div>

        <Link href="/tutor">
          <Button
            variant="primary"
            size="sm"
            icon={<MessageSquare className="h-4 w-4" />}
            className="w-full sm:w-auto"
          >
            Ask Study Assistant
          </Button>
        </Link>
      </div>

      <p className="text-sm text-slate-600 mb-4 leading-relaxed">
        Ask questions, review tricky topics, or check definitions. Every answer links directly to the relevant pages and slides in your courses.
      </p>

      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Try asking
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          {sampleQuestions.map((question, idx) => (
            <Link
              key={idx}
              href="/tutor"
              className="flex items-start justify-between gap-2 rounded-lg border border-indigo-100 bg-white/90 p-3 text-xs text-slate-700 transition-all hover:border-indigo-300 hover:bg-white hover:text-indigo-900 shadow-2xs group"
            >
              <span className="line-clamp-2 leading-relaxed font-medium">
                &ldquo;{question}&rdquo;
              </span>
              <ArrowRight className="h-3 w-3 text-slate-400 group-hover:text-indigo-600 shrink-0 mt-0.5 transition-transform group-hover:translate-x-0.5" />
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
