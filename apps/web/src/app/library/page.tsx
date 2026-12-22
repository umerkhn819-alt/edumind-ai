"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import {
  FolderArchive,
  UploadCloud,
  FileText,
  Search,
  CheckCircle2,
  Clock,
  AlertCircle,
  Loader2,
  RefreshCw,
  Trash2,
  Eye,
  LayoutGrid,
  List,
} from "lucide-react";
import { ApiClientError, coursesApi, documentsApi } from "@/lib/api-client";
import type { ApiCourse, ApiDocument } from "@/types/api";
import { UploadDocumentModal } from "@/components/library/upload-document-modal";
import { DocumentDetailModal } from "@/components/library/document-detail-modal";
import { DeleteDocumentModal } from "@/components/library/delete-document-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";

const PAGE_SIZE = 20;

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFormatLabel(mimeType: string, filename: string): string {
  const lower = filename.toLowerCase();
  if (mimeType === "application/pdf" || lower.endsWith(".pdf")) {
    return "PDF";
  }
  if (
    mimeType.includes("presentationml") ||
    lower.endsWith(".pptx")
  ) {
    return "PPTX";
  }
  if (
    mimeType.includes("wordprocessingml") ||
    lower.endsWith(".docx")
  ) {
    return "DOCX";
  }
  return "DOC";
}

function StatusBadge({ status }: { status: ApiDocument["processing_status"] }) {
  if (status === "COMPLETED") {
    return (
      <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold text-xs">
        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
        Extracted
      </span>
    );
  }
  if (status === "PROCESSING") {
    return (
      <span className="inline-flex items-center gap-1.5 text-indigo-700 font-semibold text-xs">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
        Processing
      </span>
    );
  }
  if (status === "FAILED") {
    return (
      <span className="inline-flex items-center gap-1.5 text-rose-700 font-semibold text-xs">
        <AlertCircle className="h-3.5 w-3.5 text-rose-600" />
        Failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-amber-700 font-semibold text-xs">
      <Clock className="h-3.5 w-3.5 text-amber-600" />
      Pending
    </span>
  );
}

export default function LibraryPage() {
  return (
    <Suspense fallback={<p role="status">Loading...</p>}>
      <LibraryQuery />
    </Suspense>
  );
}

function LibraryQuery() {
  const params = useSearchParams();
  const course = params?.get("course_id") ?? "";
  return <Library key={course} course={course} />;
}

function Library({ course }: { course: string }) {
  const [shelf, setShelf] = useState(true);
  const [courses, setCourses] = useState<ApiCourse[]>([]);
  const [documents, setDocuments] = useState<ApiDocument[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [offset, setOffset] = useState(0);

  const [selectedCourseId, setSelectedCourseId] = useState(course);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [retryingDocId, setRetryingDocId] = useState<string | null>(null);

  const [showUploadModal, setShowUploadModal] = useState(false);
  const [detailDocId, setDetailDocId] = useState<string | null>(null);
  const [deletingDoc, setDeletingDoc] = useState<ApiDocument | null>(null);

  const refreshDocuments = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const data = await documentsApi.list({
        courseId: selectedCourseId || undefined,
        processingStatus: statusFilter !== "ALL" ? statusFilter : undefined,
        limit: PAGE_SIZE,
        offset,
      });
      setDocuments(data.items);
      setTotalCount(data.total);
    } catch (error) {
      if (error instanceof ApiClientError) {
        setLoadError(error.detail);
      } else {
        setLoadError("Unable to load documents. Please try again.");
      }
    } finally {
      setIsLoading(false);
    }
  }, [selectedCourseId, statusFilter, offset]);

  useEffect(() => {
    let active = true;
    coursesApi
      .list()
      .then((list) => {
        if (active) {
          setCourses(list);
        }
      })
      .catch(() => {
        // Course filter falls back cleanly if course list fails independently
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    documentsApi
      .list({
        courseId: selectedCourseId || undefined,
        processingStatus: statusFilter !== "ALL" ? statusFilter : undefined,
        limit: PAGE_SIZE,
        offset,
      })
      .then((data) => {
        if (active) {
          setDocuments(data.items);
          setTotalCount(data.total);
          setLoadError(null);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          if (error instanceof ApiClientError) {
            setLoadError(error.detail);
          } else {
            setLoadError("Unable to load documents. Please try again.");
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
  }, [selectedCourseId, statusFilter, offset]);

  // Poll documents that are currently PENDING or PROCESSING (extraction or embedding)
  useEffect(() => {
    const activeDocs = documents.filter(
      (d) =>
        d.processing_status === "PENDING" ||
        d.processing_status === "PROCESSING" ||
        d.embedding_status === "PENDING" ||
        d.embedding_status === "PROCESSING"
    );
    if (activeDocs.length === 0) {
      return;
    }

    const timer = setInterval(() => {
      void Promise.all(
        activeDocs.map(async (doc) => {
          try {
            const latest = await documentsApi.status(doc.id);
            setDocuments((prev) =>
              prev.map((item) =>
                item.id === doc.id
                  ? {
                      ...item,
                      processing_status: latest.processing_status,
                      embedding_status: latest.embedding_status,
                      page_count: latest.page_count,
                      chunk_count: latest.chunk_count,
                      embedded_chunk_count: latest.embedded_chunk_count,
                      latest_job: latest.latest_job,
                    }
                  : item
              )
            );
          } catch {
            // Ignore transient polling error; next interval or manual refresh recovers
          }
        })
      );
    }, 3000);

    return () => clearInterval(timer);
  }, [documents]);

  const ownedCourseIds = useMemo(
    () => new Set(courses.filter((c) => c.is_owner).map((c) => c.id)),
    [courses]
  );

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return documents;
    }
    return documents.filter(
      (doc) =>
        doc.filename.toLowerCase().includes(q) ||
        (doc.course_code?.toLowerCase().includes(q) ?? false) ||
        (doc.course_title?.toLowerCase().includes(q) ?? false)
    );
  }, [documents, searchQuery]);

  const handleUploaded = (doc: ApiDocument) => {
    setDocuments((prev) => [doc, ...prev]);
    setTotalCount((prev) => prev + 1);
    setStatusBanner(
      `Uploaded "${doc.filename}". Document extraction has been queued.`
    );
  };

  const handleRetryProcessing = async (doc: ApiDocument) => {
    setRetryingDocId(doc.id);
    try {
      const updatedStatus = await documentsApi.retryProcessing(doc.id);
      setDocuments((prev) =>
        prev.map((item) =>
          item.id === doc.id
            ? {
                ...item,
                processing_status: updatedStatus.processing_status,
                latest_job: updatedStatus.latest_job,
              }
            : item
        )
      );
      setStatusBanner(`Re-queued processing for "${doc.filename}".`);
    } catch (error) {
      if (error instanceof ApiClientError) {
        setLoadError(error.detail);
      } else {
        setLoadError("Unable to retry document processing.");
      }
    } finally {
      setRetryingDocId(null);
    }
  };

  const handleDeleted = (documentId: string) => {
    const removed = documents.find((d) => d.id === documentId);
    setDocuments((prev) => prev.filter((d) => d.id !== documentId));
    setTotalCount((prev) => Math.max(0, prev - 1));
    if (removed) {
      setStatusBanner(`Deleted "${removed.filename}".`);
    }
  };

  const detailDoc = documents.find((d) => d.id === detailDocId);
  const canManageDetailDoc = detailDoc
    ? ownedCourseIds.has(detailDoc.course_id)
    : false;

  return (
    <div className="space-y-6 pb-12">
      {/* Header & Upload Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl md:text-2xl font-bold tracking-tight text-slate-900">
              Study Library
            </h1>
            <Badge variant="primary" size="sm">
              {totalCount} {totalCount === 1 ? "File" : "Files"}
            </Badge>
          </div>
          <p className="text-xs md:text-sm text-slate-500">
            PDF, PowerPoint and Word files. Scanned PDFs need a text layer.
          </p>
        </div>

        <Button
          variant="primary"
          size="md"
          icon={<UploadCloud className="h-4 w-4" />}
          onClick={() => setShowUploadModal(true)}
        >
          Upload Document
        </Button>
      </div>

      {/* Feedback Banner */}
      {statusBanner && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>{statusBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-emerald-700 hover:text-emerald-900 font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Search, Course & Status Filter Bar */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-white p-3 shadow-xs">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
          <div className="w-full sm:max-w-xs">
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search library" placeholder="Search by filename or course..."
              leadingIcon={<Search className="h-4 w-4" />}
            />
          </div>

          <select
            aria-label="Filter by course"
            value={selectedCourseId}
            onChange={(e) => {
              setSelectedCourseId(e.target.value);
              setOffset(0);
            }}
            className="h-9.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-hidden"
          >
            <option value="">All courses</option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.code} — {course.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2">
          <div className="flex flex-wrap items-center rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs">
            {(["ALL", "COMPLETED", "PROCESSING", "PENDING", "FAILED"] as const).map(
              (statusKey) => (
                <button
                  key={statusKey}
                  type="button"
                  onClick={() => {
                    setStatusFilter(statusKey);
                    setOffset(0);
                  }}
                  className={`px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                    statusFilter === statusKey
                      ? "bg-white text-slate-900 shadow-xs font-semibold"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {statusKey === "ALL"
                    ? "All"
                    : statusKey.charAt(0) + statusKey.slice(1).toLowerCase()}
                </button>
              )
            )}
          </div>

          <Button
            variant="ghost"
            size="sm"
            aria-label="Refresh document list"
            onClick={() => void refreshDocuments()}
            icon={<RefreshCw className="h-3.5 w-3.5" />}
          >
            Refresh
          </Button>
        </div>
      </div>

      {/* Document Table / States */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white py-16 text-slate-500">
          <Loader2 className="h-6 w-6 animate-spin text-indigo-600 mb-3" />
          <p className="text-sm font-medium">Loading study documents...</p>
        </div>
      ) : loadError ? (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-rose-200 bg-rose-50 p-5 text-rose-900"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold">
                Failed to load documents
              </h3>
              <p className="text-xs text-rose-700 mt-0.5">{loadError}</p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            icon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={() => void refreshDocuments()}
          >
            Retry
          </Button>
        </div>
      ) : filteredDocs.length > 0 ? (
        <div className="space-y-3">
          <div className="library-views">
            <button aria-pressed={shelf} onClick={() => setShelf(true)}><LayoutGrid size={16} /> Shelf</button>
            <button aria-pressed={!shelf} onClick={() => setShelf(false)}><List size={16} /> List</button>
          </div>
          <div className={shelf ? "shelf" : "rounded-xl border border-slate-200 bg-white overflow-hidden"}>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Document</th>
                    <th className="py-3 px-4">Course</th>
                    <th className="py-3 px-4">Metrics</th>
                    <th className="py-3 px-4">Processing Status</th>
                    <th className="py-3 px-4">Uploaded</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {filteredDocs.map((doc) => {
                    const isOwner = ownedCourseIds.has(doc.course_id);
                    return (
                      <tr
                        key={doc.id}
                        data-format={getFormatLabel(doc.mime_type, doc.filename)}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 shrink-0 font-bold text-[10px]">
                              {getFormatLabel(doc.mime_type, doc.filename)}
                            </div>
                            <button
                              type="button"
                              onClick={() => setDetailDocId(doc.id)}
                              className="font-semibold text-slate-900 hover:text-indigo-600 truncate max-w-xs md:max-w-sm text-left cursor-pointer"
                            >
                              {doc.filename}
                            </button>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <Badge variant="default" size="sm">
                            {doc.course_code || "Course"}
                          </Badge>
                        </td>
                        <td className="py-3.5 px-4 text-slate-500">
                          <div>{formatBytes(doc.file_size_bytes)}</div>
                          <div className="text-[11px] text-slate-400">
                            {doc.page_count !== null
                              ? `${doc.page_count} ${
                                  getFormatLabel(doc.mime_type, doc.filename) ===
                                  "PPTX"
                                    ? "slides"
                                    : "pages"
                                } • `
                              : ""}
                            {doc.chunk_count}{" "}
                            {doc.chunk_count === 1 ? "section" : "sections"}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusBadge status={doc.processing_status} />
                          {doc.processing_status === "COMPLETED" && (
                            <div className="text-[11px] text-slate-500 mt-1">
                              Study Assistant:{" "}
                              <span
                                className={
                                  doc.embedding_status === "COMPLETED"
                                    ? "text-emerald-700 font-semibold"
                                    : doc.embedding_status === "FAILED"
                                    ? "text-rose-600 font-semibold"
                                    : "text-slate-600 font-medium"
                                }
                              >
                                {doc.embedding_status === "COMPLETED"
                                  ? "Ready"
                                  : doc.embedding_status === "PROCESSING" ||
                                    doc.embedding_status === "PENDING"
                                  ? "Understanding..."
                                  : doc.embedding_status === "FAILED"
                                  ? "Needs retry"
                                  : "Not prepared"}
                              </span>
                            </div>
                          )}
                          {(doc.processing_status === "FAILED" ||
                            doc.embedding_status === "FAILED") &&
                            doc.latest_job?.error_details && (
                              <p className="text-[11px] text-rose-600 mt-1 max-w-xs line-clamp-2">
                                {doc.latest_job.error_details}
                              </p>
                            )}
                        </td>
                        <td className="py-3.5 px-4 text-slate-400 whitespace-nowrap">
                          {new Date(doc.created_at).toLocaleDateString()}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setDetailDocId(doc.id)}
                              aria-label={`View details for ${doc.filename}`}
                              title="View details & preview"
                              className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-indigo-600 cursor-pointer"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>

                            {isOwner &&
                              (doc.processing_status === "FAILED" ||
                                doc.processing_status === "PENDING") && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleRetryProcessing(doc)
                                  }
                                  disabled={retryingDocId === doc.id}
                                  aria-label={`Retry processing ${doc.filename}`}
                                  title="Try again"
                                  className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 cursor-pointer disabled:opacity-50"
                                >
                                  {retryingDocId === doc.id ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <RefreshCw className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              )}

                            {isOwner && (
                              <button
                                type="button"
                                onClick={() => setDeletingDoc(doc)}
                                aria-label={`Delete ${doc.filename}`}
                                title="Delete document"
                                className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {totalCount > PAGE_SIZE && (
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>
                Showing {offset + 1}–{Math.min(offset + PAGE_SIZE, totalCount)}{" "}
                of {totalCount}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={offset === 0}
                  onClick={() => setOffset((prev) => Math.max(0, prev - PAGE_SIZE))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={offset + PAGE_SIZE >= totalCount}
                  onClick={() => setOffset((prev) => prev + PAGE_SIZE)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <EmptyState
          icon={
            searchQuery || selectedCourseId || statusFilter !== "ALL"
              ? FolderArchive
              : FileText
          }
          title={
            searchQuery || selectedCourseId || statusFilter !== "ALL"
              ? "No matching documents"
              : "Your Study Library is empty"
          }
          description={
            searchQuery || selectedCourseId || statusFilter !== "ALL"
              ? "Try clearing your search query or switching course/status filters."
              : "Upload PDFs, PowerPoint decks, or Word documents to extract text and organize your course materials."
          }
          action={
            searchQuery || selectedCourseId || statusFilter !== "ALL" ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearchQuery("");
                  setSelectedCourseId("");
                  setStatusFilter("ALL");
                  setOffset(0);
                }}
              >
                Reset Filters
              </Button>
            ) : (
              <Button
                variant="primary"
                size="md"
                icon={<UploadCloud className="h-4 w-4" />}
                onClick={() => setShowUploadModal(true)}
              >
                Upload First Document
              </Button>
            )
          }
        />
      )}

      {/* Upload Modal */}
      <UploadDocumentModal
        isOpen={showUploadModal}
        courses={courses}
        defaultCourseId={selectedCourseId || undefined}
        onClose={() => setShowUploadModal(false)}
        onUploaded={handleUploaded}
      />

      {/* Document Details & Chunks Modal */}
      <DocumentDetailModal
        key={detailDocId || "closed"}
        documentId={detailDocId}
        canManage={canManageDetailDoc}
        onClose={() => setDetailDocId(null)}
        onStatusUpdated={() => void refreshDocuments()}
      />

      {/* Delete Confirmation Modal */}
      <DeleteDocumentModal
        document={deletingDoc}
        onClose={() => setDeletingDoc(null)}
        onDeleted={handleDeleted}
      />
    </div>
  );
}
