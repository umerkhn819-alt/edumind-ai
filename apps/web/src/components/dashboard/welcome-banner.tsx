import Link from "next/link";
import { Sparkles, BookOpen } from "lucide-react";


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
  subtitle = "Pick up where you left off, review due flashcards, or ask your Study Assistant a question.",
}: WelcomeBannerProps) {
  return (
    <section className="study-hero">
      <div>
        <p className="text-sm font-medium text-indigo-100">{term} &middot; {nextMilestone}</p>
        <h1>Welcome back, <em>{studentName}</em></h1>
        <p className="leading-relaxed text-indigo-100">{subtitle}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/tutor"><Sparkles size={17} /> Ask AI Tutor</Link>
          <Link href="/courses"><BookOpen size={17} /> View Courses</Link>
        </div>
      </div>
    </section>
  );
}
