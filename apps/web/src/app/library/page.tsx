"use client";

import { useState } from "react";
import {
  FolderArchive,
  UploadCloud,
  FileText,
  Search,
  CheckCircle2,
  HardDrive,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";

interface DocumentItem {
  id: string;
  name: string;
  courseCode: string;
  format: "pdf" | "slides" | "notes";
  size: string;
  pages: number;
  uploadedAt: string;
  parserStatus: "parsed" | "indexing" | "pending";
}

const mockDocuments: DocumentItem[] = [
  {
    id: "doc-1",
    name: "CS480_Week08_Transformer_Attention.pdf",
    courseCode: "CS 480",
    format: "pdf",
    size: "4.8 MB",
    pages: 42,
    uploadedAt: "Nov 16, 2026",
    parserStatus: "parsed",
  },
  {
    id: "doc-2",
    name: "MATH302_SVD_and_Eigenvalues_Vance.pdf",
    courseCode: "MATH 302",
    format: "pdf",
    size: "2.1 MB",
    pages: 28,
    uploadedAt: "Nov 14, 2026",
    parserStatus: "parsed",
  },
  {
    id: "doc-3",
    name: "BIO210_Gene_Editing_CRISPR_Slides.pdf",
    courseCode: "BIO 210",
    format: "slides",
    size: "8.3 MB",
    pages: 56,
    uploadedAt: "Nov 12, 2026",
    parserStatus: "parsed",
  },
  {
    id: "doc-4",
    name: "CS350_Virtual_Memory_Page_Tables.pdf",
    courseCode: "CS 350",
    format: "pdf",
    size: "3.4 MB",
    pages: 35,
    uploadedAt: "Nov 10, 2026",
    parserStatus: "parsed",
  },
  {
    id: "doc-5",
    name: "CS480_Deep_Learning_Syllabus.pdf",
    courseCode: "CS 480",
    format: "notes",
    size: "420 KB",
    pages: 6,
    uploadedAt: "Nov 02, 2026",
    parserStatus: "parsed",
  },
];

export default function LibraryPage() {
  const [searchQuery, setSearchQuery] = useState("");
  const [formatFilter, setFormatFilter] = useState("all");
  const [showUploadModal, setShowUploadModal] = useState(false);

  const filteredDocs = mockDocuments.filter((doc) => {
    const matchesQuery =
      doc.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      doc.courseCode.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesFormat =
      formatFilter === "all" || doc.format === formatFilter;

    return matchesQuery && matchesFormat;
  });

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
              32 Total Files
            </Badge>
          </div>
          <p className="text-xs md:text-sm text-slate-500">
            Repository of parsed academic slides, textbooks, and notes vectorized for RAG.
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

      {/* Docling Architecture Information Banner */}
      <div className="flex items-start gap-3 rounded-xl border border-indigo-100 bg-indigo-50/60 p-4 text-xs text-indigo-900">
        <Sparkles className="h-4.5 w-4.5 text-indigo-600 shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-indigo-950">
            Docling Document Extraction Pipeline:
          </span>{" "}
          Course materials are parsed via the open-source Docling parser to extract formulas, tables, and section hierarchies. Chunks are embedded and stored in PostgreSQL with pgvector for grounded retrieval.
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-white p-3 shadow-xs">
        <div className="w-full sm:max-w-md">
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search documents by title or course code..."
            leadingIcon={<Search className="h-4 w-4" />}
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs">
            <button
              type="button"
              onClick={() => setFormatFilter("all")}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                formatFilter === "all"
                  ? "bg-white text-slate-900 shadow-xs font-semibold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              All Formats
            </button>
            <button
              type="button"
              onClick={() => setFormatFilter("pdf")}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                formatFilter === "pdf"
                  ? "bg-white text-slate-900 shadow-xs font-semibold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              PDFs
            </button>
            <button
              type="button"
              onClick={() => setFormatFilter("slides")}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                formatFilter === "slides"
                  ? "bg-white text-slate-900 shadow-xs font-semibold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Slides
            </button>
          </div>
        </div>
      </div>

      {/* Document Table / List */}
      {filteredDocs.length > 0 ? (
        <div className="rounded-xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-4">Document Title</th>
                  <th className="py-3 px-4">Course</th>
                  <th className="py-3 px-4">Pages / Size</th>
                  <th className="py-3 px-4">RAG Index Status</th>
                  <th className="py-3 px-4">Uploaded</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {filteredDocs.map((doc) => (
                  <tr
                    key={doc.id}
                    className="hover:bg-slate-50/70 transition-colors"
                  >
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 shrink-0">
                          <FileText className="h-4 w-4" />
                        </div>
                        <span className="font-semibold text-slate-900 truncate max-w-xs md:max-w-md">
                          {doc.name}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <Badge variant="default" size="sm">
                        {doc.courseCode}
                      </Badge>
                    </td>
                    <td className="py-3.5 px-4 text-slate-500">
                      {doc.pages} pages • {doc.size}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold text-xs">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        Docling Parsed
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-slate-400">
                      {doc.uploadedAt}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <EmptyState
          icon={FolderArchive}
          title="No documents found"
          description={`No files match your search query "${searchQuery}".`}
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearchQuery("");
                setFormatFilter("all");
              }}
            >
              Reset Search
            </Button>
          }
        />
      )}

      {/* Upload Modal (Explaining Object Storage & Docling integration) */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <UploadCloud className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Upload Course Documents
                  </h3>
                  <p className="text-xs text-slate-500">
                    PDFs, PowerPoint slides, and Markdown lecture notes
                  </p>
                </div>
              </div>
            </div>

            <div className="border-2 border-dashed border-slate-200 rounded-xl p-8 text-center bg-slate-50/50">
              <HardDrive className="h-8 w-8 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-700">
                Cloud Object Storage Ingestion Preview
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
                Documents will be uploaded directly to cloud object storage (Cloudflare R2 / S3 free tier) without local disk dependence.
              </p>
            </div>

            <div className="rounded-lg bg-indigo-50 border border-indigo-100 p-3 text-xs text-indigo-900">
              <span className="font-semibold">Backend Ingestion Step (Milestone 1):</span>{" "}
              FastAPI endpoint <code className="font-mono text-indigo-800">POST /api/v1/documents/upload</code> will trigger Docling parsing in a background worker.
            </div>

            <div className="flex justify-end pt-2">
              <Button
                variant="primary"
                size="md"
                onClick={() => setShowUploadModal(false)}
              >
                Close Preview
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
