"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  RefreshCw,
  X,
} from "lucide-react";
import { ApiClientError, documentsApi } from "@/lib/api-client";
import type { ApiDocumentDetail } from "@/types/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface DocumentDetailModalProps {
  documentId: string | null;
  canManage: boolean;
  onClose: () => void;
  onStatusUpdated: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DocumentDetailModal({
  documentId,
  canManage,
  onClose,
  onStatusUpdated,
}: DocumentDetailModalProps) {
  const [detail, setDetail] = useState<ApiDocumentDetail | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [isEmbedding, setIsEmbedding] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!documentId) {
      return;
    }
    let active = true;
    documentsApi
      .get(documentId)
      .then((data) => {
        if (active) {
          setDetail(data);
          setErrorMessage(null);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          if (error instanceof ApiClientError) {
            setErrorMessage(error.detail);
          } else {
            setErrorMessage("Failed to load document details.");
          }
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [documentId]);

  if (!documentId) {
    return null;
  }

  const handleRetry = async () => {
    if (!documentId) {
      return;
    }
    setIsRetrying(true);
    setErrorMessage(null);
    try {
      await documentsApi.retryProcessing(documentId);
      const refreshed = await documentsApi.get(documentId);
      setDetail(refreshed);
      onStatusUpdated();
    } catch (error) {
      if (error instanceof ApiClientError) {
        setErrorMessage(error.detail);
      } else {
        setErrorMessage("Couldn't restart document preparation.");
      }
    } finally {
      setIsRetrying(false);
    }
  };

  const handleEmbed = async () => {
    if (!documentId) {
      return;
    }
    setIsEmbedding(true);
    setErrorMessage(null);
    try {
      await documentsApi.embedDocument(documentId);
      const refreshed = await documentsApi.get(documentId);
      setDetail(refreshed);
      onStatusUpdated();
    } catch (error) {
      if (error instanceof ApiClientError) {
        setErrorMessage(error.detail);
      } else {
        setErrorMessage("Couldn't prepare this file for Study Assistant.");
      }
    } finally {
      setIsEmbedding(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="doc-detail-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 p-5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 shrink-0">
              <FileText className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="doc-detail-modal-title"
                className="text-base font-semibold text-slate-900 truncate"
              >
                {detail?.filename || "Document Details"}
              </h3>
              <p className="text-xs text-slate-500">
                {detail?.course_code
                  ? `${detail.course_code} • ${detail.course_title}`
                  : "Loading metadata..."}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close document details"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
            >
              <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {isLoading || !detail ? (
            <div className="flex items-center justify-center py-12 text-xs text-slate-500 gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
              <span>Loading document details and content preview...</span>
            </div>
          ) : (
            <>
              {/* Metadata Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl border border-slate-200/80 bg-slate-50 p-3">
                  <div className="text-[11px] text-slate-500">Status</div>
                  <div className="mt-1">
                    <Badge
                      variant={
                        detail.processing_status === "COMPLETED"
                          ? "success"
                          : detail.processing_status === "FAILED"
                          ? "warning"
                          : "primary"
                      }
                      size="sm"
                    >
                      {detail.processing_status}
                    </Badge>
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-slate-50 p-3">
                  <div className="text-[11px] text-slate-500">File Size</div>
                  <div className="mt-1 text-xs font-semibold text-slate-900">
                    {formatBytes(detail.file_size_bytes)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-slate-50 p-3">
                  <div className="text-[11px] text-slate-500">Pages / Slides</div>
                  <div className="mt-1 text-xs font-semibold text-slate-900">
                    {detail.page_count !== null ? detail.page_count : "N/A (DOCX)"}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-slate-50 p-3">
                  <div className="text-[11px] text-slate-500">Study Assistant</div>
                  <div className="mt-1 text-xs font-semibold text-slate-900">
                    {detail.embedding_status === "COMPLETED"
                      ? "Ready"
                      : detail.embedding_status === "PROCESSING" ||
                        detail.embedding_status === "PENDING"
                      ? "Preparing..."
                      : detail.embedding_status === "FAILED"
                      ? "Needs retry"
                      : "Not prepared"}
                  </div>
                </div>
              </div>

              {/* Preparation History */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Document Preparation History
                  </h4>
                  <div className="flex items-center gap-2">
                    {canManage &&
                      detail.processing_status === "COMPLETED" &&
                      detail.embedding_status !== "COMPLETED" &&
                      detail.embedding_status !== "PROCESSING" && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleEmbed}
                          disabled={isEmbedding}
                          icon={
                            isEmbedding ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <RefreshCw className="h-3.5 w-3.5" />
                            )
                          }
                        >
                          {isEmbedding ? "Preparing..." : "Prepare for Assistant"}
                        </Button>
                      )}
                    {canManage &&
                      (detail.processing_status === "FAILED" ||
                        detail.processing_status === "PENDING") && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleRetry}
                          disabled={isRetrying}
                          icon={
                            isRetrying ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <RefreshCw className="h-3.5 w-3.5" />
                            )
                          }
                        >
                          {isRetrying ? "Retrying..." : "Try Again"}
                        </Button>
                      )}
                  </div>
                </div>

                {detail.processing_jobs.length === 0 ? (
                  <p className="text-xs text-slate-500">No preparation activity recorded yet.</p>
                ) : (
                  <div className="space-y-2">
                    {detail.processing_jobs.map((job) => (
                      <div
                        key={job.id}
                        className="rounded-xl border border-slate-200 p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                            {job.status === "COMPLETED" ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            ) : job.status === "FAILED" ? (
                              <AlertCircle className="h-3.5 w-3.5 text-rose-600" />
                            ) : (
                              <Clock className="h-3.5 w-3.5 text-indigo-600" />
                            )}
                            {job.job_type === "EMBEDDING_GENERATE"
                              ? "Understanding Your Materials"
                              : "Preparing Your Materials"}{" "}
                            —{" "}
                            {job.status === "COMPLETED"
                              ? "Ready"
                              : job.status === "FAILED"
                              ? "Needs attention"
                              : "In progress"}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {new Date(job.created_at).toLocaleString()}
                          </span>
                        </div>
                        {job.error_details && (
                          <p className="text-rose-700 bg-rose-50 rounded-md px-2.5 py-1.5 mt-1">
                            {job.error_details}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Content Preview */}
              <div className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Content Preview (First {detail.chunk_preview.length} sections)
                </h4>

                {detail.chunk_preview.length === 0 ? (
                  <p className="text-xs text-slate-500 rounded-xl border border-dashed border-slate-200 p-4 text-center">
                    No preview available yet.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {detail.chunk_preview.map((chunk) => {
                      const heading =
                        typeof chunk.metadata_json?.heading === "string"
                          ? chunk.metadata_json.heading
                          : null;
                      return (
                        <div
                          key={chunk.id}
                          className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3 text-xs space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-600">
                            <span className="rounded bg-white border border-slate-200 px-1.5 py-0.5">
                              Section {chunk.chunk_index + 1}
                            </span>
                            {chunk.page_number !== null && (
                              <span className="text-indigo-700">
                                {chunk.metadata_json?.slide_number
                                  ? `Slide ${chunk.page_number}`
                                  : `Page ${chunk.page_number}`}
                              </span>
                            )}
                            {heading && (
                              <span className="text-slate-700 truncate max-w-sm">
                                • {heading}
                              </span>
                            )}
                          </div>
                          <p className="text-slate-700 whitespace-pre-wrap leading-relaxed line-clamp-5">
                            {chunk.text_content}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        <div className="border-t border-slate-100 p-4 flex justify-end">
          <Button variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}
