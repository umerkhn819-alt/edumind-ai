import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ExamsPage from "@/app/exams/page";
import { assessmentsApi, coursesApi, documentsApi } from "@/lib/api-client";
import type {
  ApiAssessmentAttemptActive,
  ApiAssessmentAttemptDetail,
  ApiAssessmentDetail,
  ApiAssessmentSummary,
  ApiCourse,
  ApiDocumentListResponse,
} from "@/types/api";

vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>(
    "@/lib/api-client"
  );
  return {
    ...actual,
    coursesApi: {
      ...actual.coursesApi,
      list: vi.fn(),
    },
    documentsApi: {
      ...actual.documentsApi,
      listByCourse: vi.fn(),
    },
    assessmentsApi: {
      list: vi.fn(),
      get: vi.fn(),
      generate: vi.fn(),
      delete: vi.fn(),
      startOrResumeAttempt: vi.fn(),
      getAttempt: vi.fn(),
      saveAttemptDraft: vi.fn(),
      submitAttempt: vi.fn(),
    },
  };
});

const COURSE: ApiCourse = {
  id: "course-1",
  title: "Distributed Systems",
  code: "CS 401",
  description: null,
  owner_id: "user-1",
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
  is_owner: true,
  is_enrolled: true,
  document_count: 1,
  enrollment_count: 1,
};

const ASSESSMENT_SUMMARY: ApiAssessmentSummary = {
  id: "assmt-1",
  course_id: "course-1",
  course_code: "CS 401",
  course_title: "Distributed Systems",
  title: "Raft Consensus Quiz",
  topic: "Raft",
  difficulty: "medium",
  assessment_mode: "timed_exam",
  question_types: ["mcq"],
  time_limit_minutes: 15,
  question_count: 1,
  attempts_count: 0,
  latest_score_percent: null,
  best_score_percent: null,
  created_at: "2026-12-10T00:00:00Z",
};

const ACTIVE_ATTEMPT: ApiAssessmentAttemptActive = {
  id: "att-1",
  assessment_id: "assmt-1",
  assessment_title: "Raft Consensus Quiz",
  course_id: "course-1",
  course_code: "CS 401",
  assessment_mode: "timed_exam",
  time_limit_minutes: 15,
  status: "IN_PROGRESS",
  started_at: "2026-12-14T10:00:00Z",
  expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
  draft_answers: {},
  flagged_question_ids: [],
  questions: [
    {
      id: "q-1",
      question_index: 0,
      question_type: "mcq",
      topic: "Raft Elections",
      difficulty: "medium",
      prompt: "What breaks ties in Raft leader elections?",
      options: ["Randomized timeouts", "Static IDs"],
    },
  ],
};

const GRADED_REPORT: ApiAssessmentAttemptDetail = {
  id: "att-1",
  assessment_id: "assmt-1",
  assessment_title: "Raft Consensus Quiz",
  course_id: "course-1",
  course_code: "CS 401",
  status: "SUBMITTED",
  started_at: "2026-12-14T10:00:00Z",
  expires_at: null,
  submitted_at: "2026-12-14T10:02:00Z",
  duration_seconds: 120,
  score_percent: 100.0,
  points_earned: 1.0,
  points_possible: 1.0,
  topic_breakdown: [
    {
      topic: "Raft Elections",
      questions_count: 1,
      correct_count: 1,
      points_earned: 1.0,
      points_possible: 1.0,
      accuracy_percent: 100.0,
    },
  ],
  responses: [
    {
      question_id: "q-1",
      question_index: 0,
      question_type: "mcq",
      topic: "Raft Elections",
      difficulty: "medium",
      prompt: "What breaks ties in Raft leader elections?",
      options: ["Randomized timeouts", "Static IDs"],
      student_answer: "Randomized timeouts",
      flagged_for_review: true,
      correct_answer: "Randomized timeouts",
      explanation: "Randomized timeouts let one candidate collect votes first.",
      grading_rubric: null,
      is_correct: true,
      score_awarded: 1.0,
      grading_method: "exact_match",
      grading_confidence: 1.0,
      feedback: "Correct answer.",
      citations: [
        {
          source_number: 1,
          document_id: "doc-1",
          document_name: "raft_notes.pdf",
          chunk_id: "chunk-1",
          chunk_index: 0,
          page_number: 2,
          slide_number: null,
          heading: "Leader Election",
          excerpt: "Randomized election timeouts break split votes.",
          score: 0.91,
        },
      ],
    },
  ],
};

describe("Exams & Assessment UI Flows", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    vi.mocked(coursesApi.list).mockResolvedValue([COURSE]);
    vi.mocked(assessmentsApi.list).mockResolvedValue({
      items: [ASSESSMENT_SUMMARY],
      total: 1,
      limit: 20,
      offset: 0,
    });
    vi.mocked(assessmentsApi.saveAttemptDraft).mockResolvedValue(ACTIVE_ATTEMPT);
  });

  it("runs a timed exam, marks question for review, submits, and displays graded citations", async () => {
    vi.mocked(assessmentsApi.startOrResumeAttempt).mockResolvedValue(
      ACTIVE_ATTEMPT
    );
    vi.mocked(assessmentsApi.submitAttempt).mockResolvedValue(GRADED_REPORT);

    const user = userEvent.setup();
    render(<ExamsPage />);

    expect(await screen.findByText("Raft Consensus Quiz")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Start Exam/i }));
    expect(
      await screen.findByText("What breaks ties in Raft leader elections?")
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Mark for Review/i }));
    await user.click(screen.getByRole("button", { name: /Randomized timeouts/i }));
    await user.click(screen.getByRole("button", { name: /Review & Submit/i }));

    expect(
      await screen.findByText("Submit Assessment for Grading?")
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Confirm Submit/i }));

    await waitFor(() => {
      expect(assessmentsApi.submitAttempt).toHaveBeenCalledWith(
        "att-1",
        expect.objectContaining({
          answers: { "q-1": "Randomized timeouts" },
          flagged_question_ids: ["q-1"],
          timed_out: false,
        })
      );
    });

    expect(await screen.findByText("100.0%")).toBeInTheDocument();
    expect(screen.getByText(/raft_notes\.pdf/)).toBeInTheDocument();
  });

  it("opens configurator and generates a grounded assessment", async () => {
    const docList: ApiDocumentListResponse = {
      items: [
        {
          id: "doc-1",
          course_id: "course-1",
          course_code: "CS 401",
          course_title: "Distributed Systems",
          filename: "raft_notes.pdf",
          mime_type: "application/pdf",
          file_size_bytes: 1200,
          processing_status: "COMPLETED",
          embedding_status: "COMPLETED",
          page_count: 5,
          chunk_count: 5,
          embedded_chunk_count: 5,
          latest_job: null,
          created_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
        },
      ],
      total: 1,
      limit: 50,
      offset: 0,
    };
    const detail: ApiAssessmentDetail = {
      ...ASSESSMENT_SUMMARY,
      id: "assmt-new",
      title: "Generated Consensus Quiz",
      questions: ACTIVE_ATTEMPT.questions,
      attempts: [],
    };
    vi.mocked(documentsApi.listByCourse).mockResolvedValue(docList);
    vi.mocked(assessmentsApi.generate).mockResolvedValue(detail);

    const user = userEvent.setup();
    render(<ExamsPage />);

    await screen.findByText("Raft Consensus Quiz");
    await user.click(screen.getByRole("button", { name: /New Assessment/i }));

    expect(await screen.findByText("Create Practice Assessment")).toBeInTheDocument();
    await screen.findByText("raft_notes.pdf");

    await user.type(screen.getByLabelText(/Focus Topic/i), "Leader Election");
    await user.click(
      screen.getByRole("button", { name: /^Generate Assessment$/i })
    );

    await waitFor(() => {
      expect(assessmentsApi.generate).toHaveBeenCalledWith(
        expect.objectContaining({
          course_id: "course-1",
          topic: "Leader Election",
        })
      );
    });
    expect(await screen.findByText("Generated Consensus Quiz")).toBeInTheDocument();
  });
});
