"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  FileUp,
  Loader2,
  UploadCloud,
  X,
  FileText,
} from "lucide-react";
import { ApiClientError, documentsApi } from "@/lib/api-client";
import type { ApiCourse, ApiDocument } from "@/types/api";
import { Button } from "@/components/ui/button";
import { ProgressBar } from "@/components/ui/progress-bar";

interface UploadDocumentModalProps {
  isOpen: boolean;
  courses: ApiCourse[];
  defaultCourseId?: string;
  onClose: () => void;
  onUploaded: (doc: ApiDocument) => void;
}

const ACCEPTED_EXTENSIONS = new Set([".pdf", ".pptx", ".docx"]);
const MAX_UPLOAD_MB = process.env.NEXT_PUBLIC_UPLOAD_LIMIT_MB === "4" ? 4 : 25;
const MAX_CLIENT_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

function getFileExtension(name: string): string {
  const idx = name.lastIndexOf(".");
  return idx >= 0 ? name.slice(idx).toLowerCase() : "";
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

export function UploadDocumentModal({
  isOpen,
  courses,
  defaultCourseId,
  onClose,
  onUploaded,
}: UploadDocumentModalProps) {
  if (!isOpen) {
    return null;
  }

  const ownedCourses = courses.filter((c) => c.is_owner);
  const initialCourseId =
    defaultCourseId && ownedCourses.some((c) => c.id === defaultCourseId)
      ? defaultCourseId
      : ownedCourses[0]?.id || "";

  return (
    <UploadDocumentModalContent
      key={initialCourseId || "none"}
      ownedCourses={ownedCourses}
      initialCourseId={initialCourseId}
      onClose={onClose}
      onUploaded={onUploaded}
    />
  );
}

function UploadDocumentModalContent({
  ownedCourses,
  initialCourseId,
  onClose,
  onUploaded,
}: {
  ownedCourses: ApiCourse[];
  initialCourseId: string;
  onClose: () => void;
  onUploaded: (doc: ApiDocument) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedCourseId, setSelectedCourseId] = useState(initialCourseId);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [isUploading, setIsUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const validateAndSelectFile = (file: File | null) => {
    setErrorMessage(null);
    if (!file) {
      return;
    }
    const ext = getFileExtension(file.name);
    if (!ACCEPTED_EXTENSIONS.has(ext)) {
      setErrorMessage(
        "Unsupported file format. Please choose a PDF, PPTX, or DOCX file."
      );
      setSelectedFile(null);
      return;
    }
    if (file.size === 0) {
      setErrorMessage("Selected file is empty.");
      setSelectedFile(null);
      return;
    }
    if (file.size > MAX_CLIENT_BYTES) {
      setErrorMessage(`File exceeds the ${MAX_UPLOAD_MB} MB upload limit.`);
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (isUploading) {
      return;
    }
    const droppedFile = e.dataTransfer.files?.[0] ?? null;
    validateAndSelectFile(droppedFile);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!selectedCourseId) {
      setErrorMessage("Please select a course before uploading.");
      return;
    }
    if (!selectedFile) {
      setErrorMessage("Please select or drop a PDF, PPTX, or DOCX document.");
      return;
    }

    setIsUploading(true);
    setUploadProgress(0);
    try {
      const uploaded = await documentsApi.upload(
        selectedCourseId,
        selectedFile,
        (percent) => setUploadProgress(percent)
      );
      onUploaded(uploaded);
      onClose();
    } catch (error) {
      if (error instanceof ApiClientError) {
        setErrorMessage(error.detail);
      } else {
        setErrorMessage("Upload failed. Please try again.");
      }
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-doc-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <UploadCloud className="h-5 w-5" />
            </div>
            <div>
              <h3
                id="upload-doc-modal-title"
                className="text-base font-semibold text-slate-900"
              >
                Upload Course Document
              </h3>
              <p className="text-xs text-slate-500">
                Supported formats: PDF, PPTX, and DOCX (up to {MAX_UPLOAD_MB} MB)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isUploading}
            aria-label="Close upload modal"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {ownedCourses.length === 0 ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 space-y-2">
            <p className="font-semibold">You need a course before uploading</p>
            <p className="text-amber-800">
              Only course owners can upload study documents. Create a course on
              My Courses first.
            </p>
            <div className="pt-1">
              <Link href="/courses">
                <Button variant="primary" size="sm">
                  Go to My Courses
                </Button>
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
              >
                <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="upload-course-select"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Target Course
              </label>
              <select
                id="upload-course-select"
                value={selectedCourseId}
                onChange={(e) => setSelectedCourseId(e.target.value)}
                disabled={isUploading}
                className="w-full h-9.5 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20"
              >
                {ownedCourses.map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.code} — {course.title}
                  </option>
                ))}
              </select>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!isUploading) {
                  setIsDragging(true);
                }
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => !isUploading && fileInputRef.current?.click()}
              className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors cursor-pointer ${
                isDragging
                  ? "border-indigo-500 bg-indigo-50/70"
                  : "border-slate-300 bg-slate-50/60 hover:border-indigo-300 hover:bg-slate-50"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.pptx,.docx,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                onChange={(e) =>
                  validateAndSelectFile(e.target.files?.[0] ?? null)
                }
                disabled={isUploading}
                aria-label="Choose document file"
                className="sr-only"
              />

              {selectedFile ? (
                <div className="flex flex-col items-center gap-2">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
                    <FileText className="h-5 w-5" />
                  </div>
                  <p className="text-sm font-semibold text-slate-900 break-all">
                    {selectedFile.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatBytes(selectedFile.size)} • Click or drop another
                    file to replace
                  </p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-500">
                    <FileUp className="h-5 w-5" />
                  </div>
                  <p className="text-sm font-medium text-slate-800">
                    Drag and drop a file here, or click to browse
                  </p>
                  <p className="text-xs text-slate-500">
                    PDF, PowerPoint (.pptx), or Word (.docx)
                  </p>
                </div>
              )}
            </div>

            {isUploading && (
              <div className="space-y-1.5">
                <ProgressBar
                  value={uploadProgress}
                  label="Uploading to cloud storage..."
                  variant="primary"
                  size="sm"
                />
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={onClose}
                disabled={isUploading}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="md"
                disabled={isUploading || !selectedFile}
                icon={
                  isUploading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <UploadCloud className="h-4 w-4" />
                  )
                }
              >
                {isUploading ? "Uploading..." : "Upload & Process"}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
