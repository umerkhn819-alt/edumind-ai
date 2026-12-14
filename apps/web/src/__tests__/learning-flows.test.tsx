import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import FlashcardsPage from "@/app/flashcards/page";
import PlannerPage from "@/app/planner/page";
import ProgressPage from "@/app/progress/page";
import SettingsPage from "@/app/settings/page";
import {
  analyticsApi,
  coursesApi,
  flashcardsApi,
  plannerApi,
} from "@/lib/api-client";
import type {
  ApiAnalyticsOverview,
  ApiCourse,
  ApiFlashcard,
  ApiPlannerOverview,
  ApiUser,
} from "@/types/api";

const mockUpdateProfile = vi.fn();

const TEST_USER: ApiUser = {
  id: "user-1",
  email: "student@university.edu",
  full_name: "Ada Lovelace",
  is_active: true,
  major: "Computer Science",
  academic_term: "Fall 2026",
  preferred_tutor_mode: "detailed",
  daily_study_target_hours: 2.5,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
};

vi.mock("@/contexts/auth-context", () => ({
  useAuth: () => ({
    user: TEST_USER,
    isLoading: false,
    isAuthenticated: true,
    updateProfile: mockUpdateProfile,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    refreshSession: vi.fn(),
  }),
}));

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
    flashcardsApi: {
      list: vi.fn(),
      create: vi.fn(),
      generate: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      review: vi.fn(),
    },
    plannerApi: {
      overview: vi.fn(),
      createPlan: vi.fn(),
      updatePlan: vi.fn(),
      deletePlan: vi.fn(),
      createTask: vi.fn(),
      updateTask: vi.fn(),
      deleteTask: vi.fn(),
    },
    analyticsApi: {
      overview: vi.fn(),
      dashboard: vi.fn(),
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

const DUE_CARD: ApiFlashcard = {
  id: "fc-1",
  course_id: "course-1",
  course_code: "CS 401",
  document_id: null,
  topic: "Quorums",
  front_question: "What is the minimum quorum for 5 Raft nodes?",
  back_answer: "3 nodes (majority).",
  source_reference: "raft_notes.pdf (Page 1)",
  due_at: "2026-12-14T00:00:00Z",
  last_reviewed_at: null,
  review_count: 0,
  is_due: true,
  stability: null,
  difficulty: null,
  state_label: "New",
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
};

describe("Flashcards, Planner, Analytics, and Settings Flows", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(coursesApi.list).mockResolvedValue([COURSE]);
  });

  it("reviews a due flashcard with FSRS Good rating", async () => {
    vi.mocked(flashcardsApi.list).mockResolvedValue({
      items: [DUE_CARD],
      total: 1,
      due_count: 1,
    });
    vi.mocked(flashcardsApi.review).mockResolvedValue({
      flashcard: { ...DUE_CARD, is_due: false, review_count: 1 },
      rating: 3,
      scheduled_due_at: "2026-12-16T12:00:00Z",
    });

    const user = userEvent.setup();
    render(<FlashcardsPage />);

    expect(
      await screen.findByText("What is the minimum quorum for 5 Raft nodes?")
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Review Due \(1\)/i }));
    await user.click(screen.getByRole("button", { name: /Reveal Answer/i }));
    expect(screen.getByText("3 nodes (majority).")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Good/i }));

    await waitFor(() => {
      expect(flashcardsApi.review).toHaveBeenCalledWith("fc-1", 3);
    });
    expect(
      await screen.findByText("Review Session Complete")
    ).toBeInTheDocument();
  });

  it("renders planner recommendations and toggles task completion", async () => {
    const overview: ApiPlannerOverview = {
      plans: [
        {
          id: "plan-1",
          course_id: "course-1",
          course_code: "CS 401",
          course_title: "Distributed Systems",
          title: "Finals Prep",
          goal_summary: "Finish consensus modules",
          target_date: "2026-12-20",
          daily_target_minutes: 60,
          weekly_target_hours: 7,
          is_active: true,
          tasks_total: 1,
          tasks_completed: 0,
          created_at: "2026-12-10T00:00:00Z",
          updated_at: "2026-12-10T00:00:00Z",
          tasks: [
            {
              id: "task-1",
              plan_id: "plan-1",
              course_id: "course-1",
              course_code: "CS 401",
              title: "Revise Raft Safety",
              description: null,
              topic: "Raft Safety",
              due_date: "2026-12-15",
              estimated_minutes: 30,
              priority: "high",
              status: "PENDING",
              completed_at: null,
              created_at: "2026-12-10T00:00:00Z",
              updated_at: "2026-12-10T00:00:00Z",
            },
          ],
        },
      ],
      recommendations: [
        {
          priority: "high",
          category: "weak_topic",
          title: "Reinforce 'Raft Safety' (CS 401)",
          description: "Accuracy is 40% across 2 graded questions.",
          course_id: "course-1",
          course_code: "CS 401",
          action_href: "/exams?course_id=course-1",
          action_label: "Practice Topic",
          suggested_task_title: "Practice Raft Safety",
          suggested_topic: "Raft Safety",
        },
      ],
      total_tasks: 1,
      completed_tasks: 0,
      overdue_tasks: 0,
    };

    vi.mocked(plannerApi.overview).mockResolvedValue(overview);
    vi.mocked(plannerApi.updateTask).mockResolvedValue({
      ...overview.plans[0].tasks[0],
      status: "COMPLETED",
    });

    const user = userEvent.setup();
    render(<PlannerPage />);

    expect(await screen.findByText("Finals Prep")).toBeInTheDocument();
    expect(screen.getByText("Reinforce 'Raft Safety' (CS 401)")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /Toggle completion for Revise Raft Safety/i })
    );

    await waitFor(() => {
      expect(plannerApi.updateTask).toHaveBeenCalledWith("task-1", {
        status: "COMPLETED",
      });
    });
  });

  it("renders live analytics overview and persists user preferences on settings page", async () => {
    const analyticsData: ApiAnalyticsOverview = {
      overall_progress_percent: 78.5,
      study_streak_days: 4,
      total_attempts: 2,
      average_score_percent: 82.0,
      documents_indexed_count: 3,
      documents_total_count: 3,
      flashcards_total: 10,
      flashcards_due: 2,
      flashcard_reviews_7d: 8,
      tasks_completed_7d: 3,
      course_progress: [
        {
          course_id: "course-1",
          course_code: "CS 401",
          title: "Distributed Systems",
          documents_count: 3,
          indexed_documents_count: 3,
          assessments_count: 2,
          attempts_count: 2,
          average_score_percent: 82.0,
          flashcards_total: 10,
          flashcards_due: 2,
          tasks_total: 4,
          tasks_completed: 3,
          mastery_percent: 78.5,
        },
      ],
      score_trend: [
        {
          attempt_id: "att-1",
          assessment_title: "Quiz 1",
          course_code: "CS 401",
          score_percent: 82.0,
          submitted_at: "2026-12-13T10:00:00Z",
        },
      ],
      weak_topics: [
        {
          topic: "Byzantine Faults",
          course_id: "course-1",
          course_code: "CS 401",
          questions_count: 2,
          accuracy_percent: 50.0,
          tutor_question_count: 2,
          severity: "high",
          reason: "50% accuracy across 2 graded questions and 2 related AI Tutor questions",
          recommended_action: "Review notes.",
        },
      ],
      strong_topics: [],
      recommendations: [],
      weekly_activity: [
        {
          date: "2026-12-14",
          label: "Mon",
          assessments_submitted: 1,
          flashcard_reviews: 4,
          tasks_completed: 1,
          tutor_messages: 2,
          total_actions: 8,
        },
      ],
      recent_attempts: [],
    };
    vi.mocked(analyticsApi.overview).mockResolvedValue(analyticsData);
    mockUpdateProfile.mockResolvedValue({
      ...TEST_USER,
      preferred_tutor_mode: "exam",
    });

    const user = userEvent.setup();
    render(<ProgressPage />);

    expect(await screen.findByText("78.5%")).toBeInTheDocument();
    expect(screen.getByText("Byzantine Faults")).toBeInTheDocument();
    expect(screen.getByText(/4 Days/)).toBeInTheDocument();

    render(<SettingsPage />);
    await user.click(screen.getByRole("button", { name: /Exam Coach/i }));
    await user.click(screen.getByRole("button", { name: /Save Changes/i }));

    await waitFor(() => {
      expect(mockUpdateProfile).toHaveBeenCalledWith(
        expect.objectContaining({
          preferred_tutor_mode: "exam",
        })
      );
    });
  });
});
