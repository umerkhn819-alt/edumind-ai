"use client";

import { useState } from "react";
import { BookOpen, ChevronDown, ChevronUp, FileText } from "lucide-react";
import type { ApiCitationSource } from "@/types/api";

interface CitationCardsProps {
  citations: ApiCitationSource[];
}

export function CitationCards({ citations }: CitationCardsProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (citations.length === 0) {
    return null;
  }

  return (
    <div className="mt-3 pt-2.5 border-t border-slate-200/80 space-y-2">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        <BookOpen className="h-3 w-3 text-indigo-600" />
        <span>Verified Course Citations ({citations.length})</span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {citations.map((cit) => {
          const location =
            cit.slide_number !== null
              ? `Slide ${cit.slide_number}`
              : cit.page_number !== null
              ? `Page ${cit.page_number}`
              : `Chunk ${cit.chunk_index + 1}`;
          const isOpen = expandedId === cit.chunk_id;

          return (
            <button
              key={cit.chunk_id}
              type="button"
              onClick={() => setExpandedId(isOpen ? null : cit.chunk_id)}
              aria-expanded={isOpen}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                isOpen
                  ? "border-indigo-300 bg-indigo-50 text-indigo-900"
                  : "border-slate-200 bg-white text-slate-700 hover:border-indigo-200 hover:bg-indigo-50/40"
              }`}
            >
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded bg-indigo-600 px-1 text-[10px] font-bold text-white">
                {cit.source_number}
              </span>
              <FileText className="h-3 w-3 text-slate-400 shrink-0" />
              <span className="truncate max-w-[160px]">
                {cit.document_name}
              </span>
              <span className="text-slate-400">•</span>
              <span className="text-indigo-700 font-semibold">{location}</span>
              {isOpen ? (
                <ChevronUp className="h-3 w-3 text-slate-400" />
              ) : (
                <ChevronDown className="h-3 w-3 text-slate-400" />
              )}
            </button>
          );
        })}
      </div>

      {expandedId && (
        (() => {
          const active = citations.find((c) => c.chunk_id === expandedId);
          if (!active) {
            return null;
          }
          return (
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3 text-xs space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-indigo-950">
                  [Source {active.source_number}] {active.document_name}
                  {active.heading ? ` — ${active.heading}` : ""}
                </span>
                <span className="text-[11px] text-indigo-700 font-medium">
                  Relevance {(active.score * 100).toFixed(0)}%
                </span>
              </div>
              <p className="text-slate-700 leading-relaxed">{active.excerpt}</p>
            </div>
          );
        })()
      )}
    </div>
  );
}
