import Link from "next/link";

const inks = ["#234992", "#126051", "#9e4028", "#564085", "#1d4960"];

export function CourseCover({ code, id }: { code: string; id: string }) {
  const hash = Array.from(code).reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 0);
  return (
    <Link className="course-cover" href={`/library?course_id=${encodeURIComponent(id)}`}
      aria-label={`Open ${code} materials`} style={{ backgroundColor: inks[hash % inks.length] }}>
      <span>{code}</span>
      <svg viewBox="0 0 200 150" fill="none" aria-hidden="true">
        <circle cx="120" cy="75" r="34" fill="#ffb371" />
        {Array.from({ length: 20 }, (_, i) =>
          hash % 3 === 0 ? (
            <ellipse key={i} cx="120" cy="75" rx="84" ry="27" stroke="currentColor" transform={`rotate(${i*9} 120 75)`} />
          ) : hash % 3 === 1 ? (
            <rect key={i} x="54" y="9" width="132" height="132" stroke="currentColor" transform={`rotate(${i*4} 120 75) translate(${i} 0)`} />
          ) : (
            <path key={i} stroke="currentColor" transform={`translate(0 ${i * 5})`} d="M0 58C85 50 61 -32 120 13S187 48 210 0" />
          )
        )}
      </svg>
    </Link>
  );
}
