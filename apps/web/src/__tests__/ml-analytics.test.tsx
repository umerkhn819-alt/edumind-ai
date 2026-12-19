import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ProgressPage from "@/app/progress/page";
import { analyticsApi, coursesApi, mlApi } from "@/lib/api-client";
import type {
  ApiAnalyticsOverview,
  ApiCourse,
  ApiMLOverview,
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
    analyticsApi: {
      overview: vi.fn(),
      dashboard: vi.fn(),
    },
    mlApi: {
      overview: vi.fn(),
      predictions: vi.fn(),
      knowledgeTracing: vi.fn(),
      simulate: vi.fn(),
      retrain: vi.fn(),
    },
  };
});

const COURSE: ApiCourse = {
  id: "course-1",
  title: "Compiler Design",
  code: "CS 530",
  description: null,
  owner_id: "user-1",
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
  is_owner: true,
  is_enrolled: true,
  document_count: 2,
  enrollment_count: 1,
};

const BASE_ANALYTICS: ApiAnalyticsOverview = {
  overall_progress_percent: 72.0,
  study_streak_days: 5,
  total_attempts: 3,
  average_score_percent: 76.7,
  documents_indexed_count: 2,
  documents_total_count: 2,
  flashcards_total: 8,
  flashcards_due: 2,
  flashcard_reviews_7d: 12,
  tasks_completed_7d: 4,
  course_progress: [],
  score_trend: [],
  weak_topics: [],
  strong_topics: [],
  recommendations: [],
  weekly_activity: [
    {
      date: "2026-12-19",
      label: "Sat",
      assessments_submitted: 1,
      flashcard_reviews: 4,
      tasks_completed: 2,
      tutor_messages: 3,
      total_actions: 10,
    },
  ],
  recent_attempts: [],
};

const BASE_ML: ApiMLOverview = {
  generated_at: "2026-12-19T12:00:00Z",
  prediction: {
    predicted_score_percent: 82.4,
    lower_bound_percent: 74.0,
    upper_bound_percent: 90.8,
    pass_probability_percent: 89.0,
    risk_level: "on_track",
    score_velocity: 6.5,
    readiness_baseline_percent: 78.0,
    diagnostics: {
      model_mode: "sklearn_hybrid",
      model_name: "scikit-learn Ridge + LogisticRegression",
      training_samples: 24,
      student_attempts_count: 3,
      min_samples_for_global_ml: 12,
      validation_mae: 4.8,
      validation_rmse: 6.1,
      validation_r2: 0.72,
      classification_accuracy: 87.5,
      trained_at: "2026-12-19T11:55:00Z",
      status_note: "Trained on 24 real assessment attempts.",
    },
    feature_attributions: [
      {
        feature: "mean_concept_mastery",
        label: "BKT Concept Mastery",
        current_value: 0.78,
        display_value: "78%",
        impact_points: 5.2,
        direction: "positive",
      },
      {
        feature: "difficulty_numeric",
        label: "Assessment Difficulty",
        current_value: 0.55,
        display_value: "Medium",
        impact_points: -1.8,
        direction: "negative",
      },
    ],
    course_predictions: [
      {
        course_id: "course-1",
        course_code: "CS 530",
        course_title: "Compiler Design",
        predicted_score_percent: 82.4,
        lower_bound_percent: 74.0,
        upper_bound_percent: 90.8,
        pass_probability_percent: 89.0,
        risk_level: "on_track",
        mean_concept_mastery_percent: 74.0,
        attempts_count: 3,
        prior_avg_score_percent: 76.7,
        score_velocity: 6.5,
        flashcard_retention_percent: 84.0,
        task_completion_percent: 75.0,
        recommended_difficulty: "medium",
      },
    ],
    trajectory_series: [
      {
        label: "#1 Dec 15",
        timestamp: "2026-12-15T10:00:00Z",
        course_code: "CS 530",
        actual_score: 70.0,
        predicted_score: null,
        lower_bound: null,
        upper_bound: null,
        is_forecast: false,
      },
      {
        label: "#2 Dec 18",
        timestamp: "2026-12-18T10:00:00Z",
        course_code: "CS 530",
        actual_score: 83.3,
        predicted_score: 83.3,
        lower_bound: null,
        upper_bound: null,
        is_forecast: false,
      },
      {
        label: "Next (ML)",
        timestamp: "2026-12-22T10:00:00Z",
        course_code: null,
        actual_score: null,
        predicted_score: 82.4,
        lower_bound: 74.0,
        upper_bound: 90.8,
        is_forecast: true,
      },
    ],
  },
  knowledge_tracing: {
    concepts: [
      {
        id: "c-1",
        course_id: "course-1",
        course_code: "CS 530",
        topic: "LR Parsing",
        mastery_probability: 0.82,
        decayed_mastery_probability: 0.68,
        mastery_percent: 82.0,
        decayed_mastery_percent: 68.0,
        decay_delta_percent: 14.0,
        confidence_score: 0.72,
        evidence_count: 5,
        correct_count: 4,
        tutor_struggle_count: 1,
        days_since_practiced: 9.0,
        last_practiced_at: "2026-12-10T10:00:00Z",
        last_source_event: "assessment",
        recommended_difficulty: "medium",
        status: "decaying",
      },
    ],
    timeline: [
      {
        topic: "LR Parsing",
        course_id: "course-1",
        course_code: "CS 530",
        mastery_percent: 52.0,
        decayed_mastery_percent: 52.0,
        evidence_count: 1,
        source_event: "assessment",
        recorded_at: "2026-12-08T10:00:00Z",
      },
      {
        topic: "LR Parsing",
        course_id: "course-1",
        course_code: "CS 530",
        mastery_percent: 82.0,
        decayed_mastery_percent: 82.0,
        evidence_count: 5,
        source_event: "assessment",
        recorded_at: "2026-12-10T10:00:00Z",
      },
    ],
    tracked_topics_count: 1,
    average_mastery_percent: 68.0,
    decaying_topics_count: 1,
  },
  adaptive_path: [
    {
      rank: 1,
      urgency_score: 0.64,
      expected_gain_points: 8.7,
      priority: "high",
      category: "revision",
      title: "Refresh decaying concept: LR Parsing",
      rationale: "Mastery decayed from 82% to 68% over 9 days.",
      course_id: "course-1",
      course_code: "CS 530",
      topic: "LR Parsing",
      recommended_difficulty: "medium",
      page_hint: null,
      action_href: "/exams?course_id=course-1",
      action_label: "Practice (Medium)",
      suggested_task_title: "Revise LR Parsing (medium)",
    },
  ],
};

describe("Adaptive Learning Intelligence ML UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(coursesApi.list).mockResolvedValue([COURSE]);
    vi.mocked(analyticsApi.overview).mockResolvedValue(BASE_ANALYTICS);
    vi.mocked(mlApi.overview).mockResolvedValue(BASE_ML);
    vi.mocked(mlApi.simulate).mockResolvedValue({
      baseline_score_percent: 82.4,
      simulated_score_percent: 89.2,
      delta_points: 6.8,
      baseline_pass_probability_percent: 89.0,
      simulated_pass_probability_percent: 94.0,
      model_mode: "sklearn_hybrid",
      feature_changes: [],
    });
    vi.mocked(mlApi.retrain).mockResolvedValue({
      trained: true,
      message: "Retrained successfully",
      diagnostics: BASE_ML.prediction.diagnostics,
    });
  });

  it("renders sklearn forecast, validation metrics, BKT decay item, adaptive path, and triggers simulation", async () => {
    const user = userEvent.setup();
    render(<ProgressPage />);

    expect(
      await screen.findByText("Adaptive Learning Intelligence")
    ).toBeInTheDocument();
    expect(screen.getAllByText("82.4%").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("scikit-learn Ridge + Logistic")).toBeInTheDocument();
    expect(screen.getByText("±4.8 pts")).toBeInTheDocument();
    expect(screen.getByText("Refresh decaying concept: LR Parsing")).toBeInTheDocument();
    expect(screen.getAllByText("ZPD: medium").length).toBeGreaterThanOrEqual(1);

    // What-If simulator fires debounced request and renders delta
    await waitFor(
      () => {
        expect(mlApi.simulate).toHaveBeenCalled();
      },
      { timeout: 1500 }
    );
    expect(await screen.findByText("89.2%")).toBeInTheDocument();
    expect(screen.getByText(/\+6\.8 pts vs current/)).toBeInTheDocument();

    // Explicit model refresh calls retrain endpoint
    await user.click(screen.getByRole("button", { name: /Refresh Model/i }));
    await waitFor(() => {
      expect(mlApi.retrain).toHaveBeenCalledTimes(1);
    });
  });
});
