import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import LibraryPage from "@/app/library/page";
import { coursesApi, documentsApi } from "@/lib/api-client";
import type {
  ApiCourse,
  ApiDocument,
  ApiDocumentDetail,
} from "@/types/api";

vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>(
    "@/lib/api-client"
  );
  return {
    ...actual,
    coursesApi: {
      list: vi.fn(),
      get: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      enroll: vi.fn(),
      listEnrollments: vi.fn(),
      unenroll: vi.fn(),
    },
    documentsApi: {
      list: vi.fn(),
      listByCourse: vi.fn(),
      get: vi.fn(),
      status: vi.fn(),
      retryProcessing: vi.fn(),
      delete: vi.fn(),
      upload: vi.fn(),
    },
  };
});

const OWNED_COURSE: ApiCourse = {
  id: "course-1",
  title: "Distributed Systems",
  code: "CS 401",
  description: "Consensus protocols",
  owner_id: "user-1",
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
  is_owner: true,
  is_enrolled: true,
  document_count: 2,
  enrollment_count: 1,
};

const DOC_COMPLETED: ApiDocument = {
  id: "doc-1",
  course_id: "course-1",
  course_code: "CS 401",
  course_title: "Distributed Systems",
  filename: "raft_consensus.pdf",
  mime_type: "application/pdf",
  file_size_bytes: 204800,
  processing_status: "COMPLETED",
  embedding_status: "COMPLETED",
  page_count: 14,
  chunk_count: 18,
  embedded_chunk_count: 18,
  latest_job: {
    id: "job-1",
    document_id: "doc-1",
    job_type: "DOCUMENT_PARSE",
    status: "COMPLETED",
    error_details: null,
    started_at: "2026-11-20T10:00:00Z",
    completed_at: "2026-11-20T10:00:02Z",
    created_at: "2026-11-20T10:00:00Z",
    updated_at: "2026-11-20T10:00:02Z",
  },
  created_at: "2026-11-20T10:00:00Z",
  updated_at: "2026-11-20T10:00:02Z",
};

const DOC_FAILED: ApiDocument = {
  id: "doc-2",
  course_id: "course-1",
  course_code: "CS 401",
  course_title: "Distributed Systems",
  filename: "scanned_notes.pdf",
  mime_type: "application/pdf",
  file_size_bytes: 102400,
  processing_status: "FAILED",
  embedding_status: "NOT_STARTED",
  page_count: null,
  chunk_count: 0,
  embedded_chunk_count: 0,
  latest_job: {
    id: "job-2",
    document_id: "doc-2",
    job_type: "DOCUMENT_PARSE",
    status: "FAILED",
    error_details:
      "No extractable text found in PDF. This file appears to be scanned or image-only, and OCR processing is not currently enabled.",
    started_at: "2026-11-21T10:00:00Z",
    completed_at: "2026-11-21T10:00:01Z",
    created_at: "2026-11-21T10:00:00Z",
    updated_at: "2026-11-21T10:00:01Z",
  },
  created_at: "2026-11-21T10:00:00Z",
  updated_at: "2026-11-21T10:00:01Z",
};

describe("Study Library document upload, status, details, and delete flows", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(coursesApi.list).mockResolvedValue([OWNED_COURSE]);
  });

  it("lists documents, opens detail chunk preview, and triggers retry on failed jobs", async () => {
    const user = userEvent.setup();
    vi.mocked(documentsApi.list).mockResolvedValue({
      items: [DOC_COMPLETED, DOC_FAILED],
      total: 2,
      limit: 20,
      offset: 0,
    });

    const docDetail: ApiDocumentDetail = {
      ...DOC_COMPLETED,
      processing_jobs: DOC_COMPLETED.latest_job
        ? [DOC_COMPLETED.latest_job]
        : [],
      chunk_preview: [
        {
          id: "chunk-1",
          chunk_index: 0,
          text_content: "Raft elects a distinguished leader for log replication.",
          page_number: 1,
          metadata_json: { source_format: "pdf", heading: "Page 1" },
        },
      ],
    };
    vi.mocked(documentsApi.get).mockResolvedValueOnce(docDetail);
    vi.mocked(documentsApi.retryProcessing).mockResolvedValueOnce({
      document_id: DOC_FAILED.id,
      course_id: DOC_FAILED.course_id,
      filename: DOC_FAILED.filename,
      processing_status: "PENDING",
      embedding_status: "NOT_STARTED",
      page_count: null,
      chunk_count: 0,
      embedded_chunk_count: 0,
      latest_job: {
        ...DOC_FAILED.latest_job!,
        id: "job-retry",
        status: "PENDING",
        error_details: null,
      },
      jobs: [],
    });

    render(<LibraryPage />);

    await waitFor(() => {
      expect(screen.getByText("raft_consensus.pdf")).toBeInTheDocument();
      expect(screen.getByText("scanned_notes.pdf")).toBeInTheDocument();
    });

    const table = screen.getByRole("table");
    expect(within(table).getByText("Extracted")).toBeInTheDocument();
    expect(within(table).getByText("Failed")).toBeInTheDocument();
    expect(
      screen.getByText(/OCR processing is not currently enabled/i)
    ).toBeInTheDocument();

    // Open details modal and inspect chunk preview
    await user.click(
      screen.getByRole("button", {
        name: "View details for raft_consensus.pdf",
      })
    );

    await waitFor(() => {
      expect(
        screen.getByText(
          "Raft elects a distinguished leader for log replication."
        )
      ).toBeInTheDocument();
    });

    await user.click(
      screen.getByRole("button", { name: "Close document details" })
    );

    // Retry failed document processing
    await user.click(
      screen.getByRole("button", { name: "Retry processing scanned_notes.pdf" })
    );

    await waitFor(() => {
      expect(documentsApi.retryProcessing).toHaveBeenCalledWith("doc-2");
      expect(within(table).getByText("Pending")).toBeInTheDocument();
    });
  });

  it("uploads a valid file, rejects invalid file extensions, and deletes a document", async () => {
    const user = userEvent.setup({ applyAccept: false });
    vi.mocked(documentsApi.list).mockResolvedValue({
      items: [],
      total: 0,
      limit: 20,
      offset: 0,
    });

    const uploadedDoc: ApiDocument = {
      ...DOC_COMPLETED,
      id: "doc-uploaded",
      filename: "lecture_slides.pptx",
      mime_type:
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      processing_status: "PENDING",
      embedding_status: "NOT_STARTED",
      page_count: null,
      chunk_count: 0,
      embedded_chunk_count: 0,
    };

    vi.mocked(documentsApi.upload).mockResolvedValueOnce(uploadedDoc);
    vi.mocked(documentsApi.delete).mockResolvedValueOnce(undefined);

    render(<LibraryPage />);

    await waitFor(() => {
      expect(
        screen.getByText("Your Study Library is empty")
      ).toBeInTheDocument();
    });

    // Open Upload modal
    await user.click(
      screen.getByRole("button", { name: "Upload First Document" })
    );

    const fileInput = screen.getByLabelText("Choose document file");

    // Try unsupported .txt file (applyAccept: false lets us test JS validation)
    const badFile = new File(["plain text"], "notes.txt", {
      type: "text/plain",
    });
    await user.upload(fileInput, badFile);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Unsupported file format"
    );
    expect(documentsApi.upload).not.toHaveBeenCalled();

    // Upload valid .pptx file
    const goodFile = new File(["pptx-binary"], "lecture_slides.pptx", {
      type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    });
    await user.upload(fileInput, goodFile);
    await user.click(
      screen.getByRole("button", { name: "Upload & Process" })
    );

    await waitFor(() => {
      expect(documentsApi.upload).toHaveBeenCalledWith(
        "course-1",
        goodFile,
        expect.any(Function)
      );
      expect(screen.getByText("lecture_slides.pptx")).toBeInTheDocument();
    });

    // Delete uploaded document
    await user.click(
      screen.getByRole("button", { name: "Delete lecture_slides.pptx" })
    );
    await user.click(
      screen.getByRole("button", { name: "Delete Document" })
    );

    await waitFor(() => {
      expect(documentsApi.delete).toHaveBeenCalledWith("doc-uploaded");
      expect(screen.queryByText("lecture_slides.pptx")).not.toBeInTheDocument();
    });
  });
});
