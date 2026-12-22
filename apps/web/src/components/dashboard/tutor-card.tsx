import Link from "next/link";
import { ArrowUpRight, BookOpenText, Layers, PencilLine } from "lucide-react";

const tools = [
  { href: "/tutor", title: "Ask your tutor", detail: "Explore your course notes", icon: BookOpenText },
  { href: "/flashcards", title: "Review flashcards", detail: "Revisit cards due today", icon: Layers },
  { href: "/exams", title: "Practice a quiz", detail: "Test what you remember", icon: PencilLine },
];

export function TutorLauncherCard() {
  return (
    <section aria-labelledby="desk-title">
      <h2 id="desk-title" className="desk-title">Study desk</h2>
      <div className="study-desk">
        {tools.map(({ href, title, detail, icon: Icon }) => (
          <Link key={href} href={href}>
            <span className="desk-book" aria-hidden="true"><Icon size={21} /></span>
            <span>
              <strong>{title}</strong>
              <span className="block mt-1 text-sm">{detail}</span>
            </span>
            <ArrowUpRight size={19} aria-hidden="true" />
          </Link>
        ))}
      </div>
    </section>
  );
}
