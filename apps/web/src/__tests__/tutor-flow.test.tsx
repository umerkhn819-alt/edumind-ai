import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import TutorPage from "@/app/tutor/page";
import { ApiClientError, coursesApi, tutorApi } from "@/lib/api-client";
import type {
  ApiCourse,
  ApiCourseSourcesSummary,
  ApiTutorConversation,
  ApiTutorConversationDetail,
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
      embedDocument: vi.fn(),
      embedCourse: vi.fn(),
      upload: vi.fn(),
    },
    tutorApi: {
      getCourseSources: vi.fn(),
      listConversations: vi.fn(),
      createConversation: vi.fn(),
      getConversation: vi.fn(),
      deleteConversation: vi.fn(),
      streamMessage: vi.fn(),
    },
  };
});

const COURSE: ApiCourse = {
  id: "course-1",
  title: "Distributed Systems",
  code: "CS 401",
  description: "Consensus & replication",
  owner_id: "user-1",
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
  is_owner: true,
  is_enrolled: true,
  document_count: 1,
  enrollment_count: 1,
};

const SOURCES_SUMMARY: ApiCourseSourcesSummary = {
  course_id: "course-1",
  course_code: "CS 401",
  course_title: "Distributed Systems",
  is_owner: true,
  total_documents: 1,
  extracted_documents: 1,
  embedded_documents: 1,
  total_chunks: 4,
  embedded_chunks: 4,
  ai_configured: true,
  documents: [
    {
      id: "doc-1",
      course_id: "course-1",
      course_code: "CS 401",
      course_title: "Distributed Systems",
      filename: "raft_notes.pdf",
      mime_type: "application/pdf",
      file_size_bytes: 120000,
      processing_status: "COMPLETED",
      embedding_status: "COMPLETED",
      page_count: 4,
      chunk_count: 4,
      embedded_chunk_count: 4,
      latest_job: null,
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
    },
  ],
};

describe("AI Tutor workspace flows", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(coursesApi.list).mockResolvedValue([COURSE]);
    vi.mocked(tutorApi.getCourseSources).mockResolvedValue(SOURCES_SUMMARY);
  });

  it("loads grounding sources, streams grounded response with expandable citations, and handles API errors", async () => {
    const user = userEvent.setup();
    vi.mocked(tutorApi.listConversations).mockResolvedValueOnce([]);

    const createdConv: ApiTutorConversation = {
      id: "conv-1",
      course_id: "course-1",
      course_code: "CS 401",
      course_title: "Distributed Systems",
      title: "New Study Session",
      tutor_mode: "detailed",
      message_count: 0,
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
    };
    vi.mocked(tutorApi.createConversation).mockResolvedValueOnce(createdConv);

    const citation = {
      source_number: 1,
      document_id: "doc-1",
      document_name: "raft_notes.pdf",
      chunk_id: "chunk-1",
      chunk_index: 0,
      page_number: 2,
      slide_number: null,
      heading: "Page 2",
      excerpt: "Raft uses randomized election timeouts to avoid split votes.",
      score: 0.92,
    };

    vi.mocked(tutorApi.streamMessage).mockImplementationOnce(
      async (_convId, _payload, handlers) => {
        handlers.onCitations?.([citation], true);
        handlers.onDelta?.("Raft avoids split votes via randomized timeouts [Source 1].");
        handlers.onDone?.({
          conversation_id: "conv-1",
          conversation_title: "How does Raft avoid split votes?",
          user_message: {
            id: "msg-u1",
            conversation_id: "conv-1",
            role: "user",
            content: "How does Raft avoid split votes?",
            citations: [],
            model_name: null,
            grounded: true,
            created_at: "2026-12-01T00:00:01Z",
          },
          assistant_message: {
            id: "msg-a1",
            conversation_id: "conv-1",
            role: "assistant",
            content: "Raft avoids split votes via randomized timeouts [Source 1].",
            citations: [citation],
            model_name: "gemini-2.5-flash",
            grounded: true,
            created_at: "2026-12-01T00:00:02Z",
          },
        });
      }
    );

    render(<TutorPage />);

    await waitFor(() => {
      expect(screen.getByText("raft_notes.pdf")).toBeInTheDocument();
      expect(screen.getAllByText("1/1 ready").length).toBeGreaterThanOrEqual(1);
    });

    const input = screen.getByPlaceholderText(
      "Ask a question about CS 401..."
    );
    await user.type(input, "How does Raft avoid split votes?");
    await user.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => {
      expect(tutorApi.createConversation).toHaveBeenCalledWith({
        course_id: "course-1",
        tutor_mode: "detailed",
      });
      expect(
        screen.getByText(
          "Raft avoids split votes via randomized timeouts [Source 1]."
        )
      ).toBeInTheDocument();
      expect(screen.getByText("Sources from Your Materials (1)")).toBeInTheDocument();
    });

    // Click citation pill to expand excerpt
    await user.click(screen.getByRole("button", { name: /Page 2/i }));
    expect(
      screen.getByText(
        "Raft uses randomized election timeouts to avoid split votes."
      )
    ).toBeInTheDocument();

    // Test rate-limit error restores user input cleanly
    vi.mocked(tutorApi.streamMessage).mockRejectedValueOnce(
      new ApiClientError(429, "Cloud AI generation rate limit exceeded.")
    );
    await user.type(input, "Follow up question");
    await user.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Cloud AI generation rate limit exceeded."
      );
      expect(input).toHaveValue("Follow up question");
    });
  });

  it("loads persisted conversation history and renders ungrounded warning when context is insufficient", async () => {
    const existingConv: ApiTutorConversation = {
      id: "conv-existing",
      course_id: "course-1",
      course_code: "CS 401",
      course_title: "Distributed Systems",
      title: "Off-topic check",
      tutor_mode: "exam",
      message_count: 2,
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
    };
    const detail: ApiTutorConversationDetail = {
      ...existingConv,
      messages: [
        {
          id: "m1",
          conversation_id: "conv-existing",
          role: "user",
          content: "What is the recipe for pasta?",
          citations: [],
          model_name: null,
          grounded: true,
          created_at: "2026-12-01T00:00:00Z",
        },
        {
          id: "m2",
          conversation_id: "conv-existing",
          role: "assistant",
          content: "Your uploaded CS 401 materials do not cover this topic.",
          citations: [],
          model_name: null,
          grounded: false,
          created_at: "2026-12-01T00:00:01Z",
        },
      ],
    };

    vi.mocked(tutorApi.listConversations).mockResolvedValueOnce([existingConv]);
    vi.mocked(tutorApi.getConversation).mockResolvedValueOnce(detail);

    render(<TutorPage />);

    await waitFor(() => {
      expect(
        screen.getByText("Your uploaded CS 401 materials do not cover this topic.")
      ).toBeInTheDocument();
      expect(
        screen.getByText("Couldn't find enough info in your materials")
      ).toBeInTheDocument();
    });
  });
});
