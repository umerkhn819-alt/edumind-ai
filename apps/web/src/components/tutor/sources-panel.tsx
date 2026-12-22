"use client";

import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { ApiCourseSourcesSummary } from "@/types/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface SourcesPanelProps {
  sources: ApiCourseSourcesSummary | null;
  isLoading: boolean;
  selectedDocumentIds: string[];
  onToggleDocument: (docId: string) => void;
  onGenerateEmbeddings: () => void;
  isEmbedding: boolean;
}

export function SourcesPanel({
  sources,
  isLoading,
  selectedDocumentIds,
  onToggleDocument,
  onGenerateEmbeddings,
  isEmbedding,
}: SourcesPanelProps) {
  const needsEmbeddings =
    sources !== null &&
    sources.extracted_documents > 0 &&
    sources.embedded_chunks < sources.total_chunks;

  return (
    <div className="flex flex-col rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs h-full overflow-hidden">
      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
          <FileText className="h-4 w-4 text-indigo-600" />
          <span>Course Materials</span>
        </div>
        {sources && (
          <Badge variant="primary" size="sm">
            {sources.embedded_documents}/{sources.total_documents} ready
          </Badge>
        )}
      </div>

      {isLoading ? (
        <div className="flex-1 flex items-center justify-center py-8 text-xs text-slate-500 gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
          <span>Loading sources...</span>
        </div>
      ) : !sources ? (
        <div className="flex-1 flex items-center justify-center py-8 text-xs text-slate-400 text-center">
          Select a course to see which materials are ready to use.
        </div>
      ) : (
        <>
          <p className="text-[11px] text-slate-500 mt-2.5 mb-2.5 leading-relaxed">
            {selectedDocumentIds.length > 0
              ? `Scoped to ${selectedDocumentIds.length} selected document${
                  selectedDocumentIds.length === 1 ? "" : "s"
                }.`
              : "Using all ready materials in this course."}
          </p>

          {!sources.ai_configured && (
            <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900 flex items-start gap-2">
              <AlertCircle className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
              <span>
                The Study Assistant is temporarily unavailable. Please try again later.
              </span>
            </div>
          )}

          {sources.is_owner && needsEmbeddings && sources.ai_configured && (
            <div className="mb-3">
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={onGenerateEmbeddings}
                disabled={isEmbedding}
                icon={
                  isEmbedding ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                  )
                }
              >
                {isEmbedding ? "Understanding materials..." : "Prepare for Study Assistant"}
              </Button>
            </div>
          )}

          <div className="space-y-2 flex-1 overflow-y-auto pr-1">
            {sources.documents.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 p-4 text-center space-y-2">
                <p className="text-xs text-slate-500">
                  No documents uploaded for {sources.course_code} yet.
                </p>
                <Link href="/library">
                  <Button variant="outline" size="sm">
                    Upload in Study Library
                  </Button>
                </Link>
              </div>
            ) : (
              sources.documents.map((doc) => {
                const isSelected = selectedDocumentIds.includes(doc.id);
                const isEmbedded = doc.embedding_status === "COMPLETED";
                const isExtracted = doc.processing_status === "COMPLETED";

                return (
                  <label
                    key={doc.id}
                    className={`flex items-start gap-2 p-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-indigo-50/70 border-indigo-200"
                        : "bg-slate-50 border-slate-100 hover:border-slate-200"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => onToggleDocument(doc.id)}
                      disabled={!isExtracted}
                      className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-medium text-slate-800 truncate">
                          {doc.filename}
                        </span>
                        {isEmbedded ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                        ) : doc.processing_status === "FAILED" ? (
                          <AlertCircle className="h-3.5 w-3.5 text-rose-500 shrink-0" />
                        ) : (
                          <Clock className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                        )}
                      </div>
                      <span className="text-[10px] text-slate-500 block mt-0.5">
                        {doc.embedding_status === "COMPLETED"
                          ? "Ready to use"
                          : doc.embedding_status === "PROCESSING" ||
                            doc.embedding_status === "PENDING"
                          ? "Understanding your materials..."
                          : doc.embedding_status === "FAILED"
                          ? "Needs retry"
                          : isExtracted
                          ? "Waiting to prepare"
                          : doc.processing_status === "FAILED"
                          ? "Preparation failed"
                          : "Preparing your materials..."}
                      </span>
                    </div>
                  </label>
                );
              })
            )}
          </div>

          <div className="mt-3 pt-3 border-t border-slate-100">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              <span>Answers cite your course materials only</span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
