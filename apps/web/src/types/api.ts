export interface ApiUser {
  id: string;
  email: string;
  full_name: string;
  is_active: boolean;
  major?: string | null;
  academic_term?: string | null;
  preferred_tutor_mode?: TutorMode;
  daily_study_target_hours?: number;
  created_at: string;
  updated_at: string;
}

export interface UserPreferencesUpdatePayload {
  full_name?: string;
  major?: string | null;
  academic_term?: string | null;
  preferred_tutor_mode?: TutorMode;
  daily_study_target_hours?: number;
}

export interface AuthResponse {
  user: ApiUser;
  token_type: "cookie";
  csrf_token: string;
}

export interface ApiCourse {
  id: string;
  title: string;
  code: string;
  description: string | null;
  owner_id: string;
  created_at: string;
  updated_at: string;
  is_owner: boolean;
  is_enrolled: boolean;
  document_count: number;
  enrollment_count: number;
}

export interface CourseCreatePayload {
  title: string;
  code: string;
  description?: string | null;
}

export interface CourseUpdatePayload {
  title?: string;
  code?: string;
  description?: string | null;
}

export interface ApiEnrollment {
  id: string;
  user_id: string;
  course_id: string;
  enrolled_at: string;
  course: ApiCourse | null;
}

export type DocumentProcessingStatus =
  | "PENDING"
  | "PROCESSING"
  | "COMPLETED"
  | "FAILED";

export type DocumentEmbeddingStatus =
  | "NOT_STARTED"
  | "PENDING"
  | "PROCESSING"
  | "COMPLETED"
  | "FAILED";

export interface ApiProcessingJob {
  id: string;
  document_id: string;
  job_type: string;
  status: DocumentProcessingStatus;
  error_details: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ApiDocumentChunkSummary {
  id: string;
  chunk_index: number;
  text_content: string;
  page_number: number | null;
  metadata_json: Record<string, unknown> | null;
}

export interface ApiDocument {
  id: string;
  course_id: string;
  course_code: string | null;
  course_title: string | null;
  filename: string;
  mime_type: string;
  file_size_bytes: number;
  processing_status: DocumentProcessingStatus;
  embedding_status: DocumentEmbeddingStatus;
  page_count: number | null;
  chunk_count: number;
  embedded_chunk_count: number;
  latest_job: ApiProcessingJob | null;
  created_at: string;
  updated_at: string;
}

export interface ApiDocumentDetail extends ApiDocument {
  processing_jobs: ApiProcessingJob[];
  chunk_preview: ApiDocumentChunkSummary[];
}

export interface ApiDocumentListResponse {
  items: ApiDocument[];
  total: number;
  limit: number;
  offset: number;
}

export interface ApiDocumentProcessingStatusResponse {
  document_id: string;
  course_id: string;
  filename: string;
  processing_status: DocumentProcessingStatus;
  embedding_status: DocumentEmbeddingStatus;
  page_count: number | null;
  chunk_count: number;
  embedded_chunk_count: number;
  latest_job: ApiProcessingJob | null;
  jobs: ApiProcessingJob[];
}

export interface ApiCourseEmbeddingTriggerResponse {
  course_id: string;
  queued_documents: number;
  document_ids: string[];
}

export type TutorMode = "socratic" | "detailed" | "exam";

export interface ApiCitationSource {
  source_number: number;
  document_id: string;
  document_name: string;
  chunk_id: string;
  chunk_index: number;
  page_number: number | null;
  slide_number: number | null;
  heading: string | null;
  excerpt: string;
  score: number;
}

export interface ApiTutorMessage {
  id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  citations: ApiCitationSource[];
  model_name: string | null;
  grounded: boolean;
  created_at: string;
}

export interface ApiTutorConversation {
  id: string;
  course_id: string;
  course_code: string | null;
  course_title: string | null;
  title: string;
  tutor_mode: TutorMode | string;
  message_count: number;
  created_at: string;
  updated_at: string;
}

export interface ApiTutorConversationDetail extends ApiTutorConversation {
  messages: ApiTutorMessage[];
}

export interface ApiCourseSourcesSummary {
  course_id: string;
  course_code: string;
  course_title: string;
  is_owner: boolean;
  total_documents: number;
  extracted_documents: number;
  embedded_documents: number;
  total_chunks: number;
  embedded_chunks: number;
  ai_configured: boolean;
  documents: ApiDocument[];
}

export type QuestionType =
  | "mcq"
  | "true_false"
  | "short_answer"
  | "conceptual"
  | "scenario";
export type DifficultyLevel = "easy" | "medium" | "hard" | "mixed";
export type AssessmentMode = "practice" | "timed_exam" | "diagnostic";
export type AttemptStatus = "IN_PROGRESS" | "SUBMITTED" | "TIMED_OUT";

export interface AssessmentGeneratePayload {
  course_id: string;
  title?: string | null;
  document_ids?: string[] | null;
  topic?: string | null;
  difficulty: DifficultyLevel;
  question_count: number;
  question_types: QuestionType[];
  time_limit_minutes?: number | null;
  assessment_mode: AssessmentMode;
}

export interface ApiAssessmentQuestionStudentView {
  id: string;
  question_index: number;
  question_type: QuestionType;
  topic: string;
  difficulty: string;
  prompt: string;
  options: string[] | null;
}

export interface ApiAssessmentAttemptSummary {
  id: string;
  assessment_id: string;
  assessment_title: string | null;
  course_id: string | null;
  course_code: string | null;
  status: AttemptStatus | string;
  started_at: string;
  expires_at: string | null;
  submitted_at: string | null;
  duration_seconds: number | null;
  score_percent: number | null;
  points_earned: number | null;
  points_possible: number | null;
}

export interface ApiAssessmentSummary {
  id: string;
  course_id: string;
  course_code: string | null;
  course_title: string | null;
  title: string;
  topic: string | null;
  difficulty: string;
  assessment_mode: string;
  question_types: string[];
  time_limit_minutes: number | null;
  question_count: number;
  attempts_count: number;
  latest_score_percent: number | null;
  best_score_percent: number | null;
  created_at: string;
}

export interface ApiAssessmentDetail extends ApiAssessmentSummary {
  questions: ApiAssessmentQuestionStudentView[];
  attempts: ApiAssessmentAttemptSummary[];
}

export interface ApiAssessmentListResponse {
  items: ApiAssessmentSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface ApiAssessmentAttemptActive {
  id: string;
  assessment_id: string;
  assessment_title: string;
  course_id: string;
  course_code: string | null;
  assessment_mode: string;
  time_limit_minutes: number | null;
  status: AttemptStatus | string;
  started_at: string;
  expires_at: string | null;
  draft_answers: Record<string, string>;
  flagged_question_ids: string[];
  questions: ApiAssessmentQuestionStudentView[];
}

export interface ApiTopicPerformanceItem {
  topic: string;
  questions_count: number;
  correct_count: number;
  points_earned: number;
  points_possible: number;
  accuracy_percent: number;
}

export interface ApiAssessmentQuestionReview {
  question_id: string;
  question_index: number;
  question_type: string;
  topic: string;
  difficulty: string;
  prompt: string;
  options: string[] | null;
  student_answer: string | null;
  flagged_for_review: boolean;
  correct_answer: string;
  explanation: string;
  grading_rubric: string | null;
  is_correct: boolean | null;
  score_awarded: number;
  grading_method: string;
  grading_confidence: number | null;
  feedback: string | null;
  citations: ApiCitationSource[];
}

export interface ApiAssessmentAttemptDetail extends ApiAssessmentAttemptSummary {
  topic_breakdown: ApiTopicPerformanceItem[];
  responses: ApiAssessmentQuestionReview[];
}

export type TaskPriority = "low" | "medium" | "high";
export type TaskStatus = "PENDING" | "IN_PROGRESS" | "COMPLETED";

export interface ApiStudyTask {
  id: string;
  plan_id: string;
  course_id: string | null;
  course_code: string | null;
  title: string;
  description: string | null;
  topic: string | null;
  due_date: string | null;
  estimated_minutes: number;
  priority: TaskPriority | string;
  status: TaskStatus | string;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ApiStudyPlan {
  id: string;
  course_id: string | null;
  course_code: string | null;
  course_title: string | null;
  title: string;
  goal_summary: string | null;
  target_date: string | null;
  daily_target_minutes: number;
  weekly_target_hours: number;
  is_active: boolean;
  tasks_total: number;
  tasks_completed: number;
  tasks: ApiStudyTask[];
  created_at: string;
  updated_at: string;
}

export interface ApiAdaptiveRecommendation {
  priority: "high" | "medium" | "low";
  category: "weak_topic" | "flashcards" | "overdue_task" | "indexing" | "exam";
  title: string;
  description: string;
  course_id: string | null;
  course_code: string | null;
  action_href: string;
  action_label: string;
  suggested_task_title: string | null;
  suggested_topic: string | null;
}

export interface ApiPlannerOverview {
  plans: ApiStudyPlan[];
  recommendations: ApiAdaptiveRecommendation[];
  total_tasks: number;
  completed_tasks: number;
  overdue_tasks: number;
}

export interface ApiFlashcard {
  id: string;
  course_id: string;
  course_code: string | null;
  document_id: string | null;
  topic: string;
  front_question: string;
  back_answer: string;
  source_reference: string | null;
  due_at: string;
  last_reviewed_at: string | null;
  review_count: number;
  is_due: boolean;
  stability: number | null;
  difficulty: number | null;
  state_label: string;
  created_at: string;
  updated_at: string;
}

export interface ApiFlashcardListResponse {
  items: ApiFlashcard[];
  total: number;
  due_count: number;
}

export interface ApiFlashcardReviewResponse {
  flashcard: ApiFlashcard;
  rating: number;
  scheduled_due_at: string;
}

export interface ApiCourseProgressItem {
  course_id: string;
  course_code: string;
  title: string;
  documents_count: number;
  indexed_documents_count: number;
  assessments_count: number;
  attempts_count: number;
  average_score_percent: number | null;
  flashcards_total: number;
  flashcards_due: number;
  tasks_total: number;
  tasks_completed: number;
  mastery_percent: number;
}

export interface ApiScoreTrendPoint {
  attempt_id: string;
  assessment_title: string;
  course_code: string | null;
  score_percent: number;
  submitted_at: string;
}

export interface ApiTopicDiagnosticItem {
  topic: string;
  course_id: string | null;
  course_code: string | null;
  questions_count: number;
  accuracy_percent: number;
  tutor_question_count: number;
  severity: "high" | "medium" | "strong";
  reason: string;
  recommended_action: string;
}

export interface ApiLearningPathRecommendation {
  priority: "high" | "medium" | "low";
  category: "revision" | "assessment" | "flashcards" | "tutor" | "planner";
  title: string;
  description: string;
  course_id: string | null;
  course_code: string | null;
  document_id: string | null;
  page_hint: string | null;
  action_href: string;
  action_label: string;
}

export interface ApiStudyActivityDay {
  date: string;
  label: string;
  assessments_submitted: number;
  flashcard_reviews: number;
  tasks_completed: number;
  tutor_messages: number;
  total_actions: number;
}

export interface ApiRecentTutorConversation {
  id: string;
  course_id: string;
  course_code: string | null;
  title: string;
  tutor_mode: string;
  updated_at: string;
}

export interface ApiAnalyticsOverview {
  overall_progress_percent: number;
  study_streak_days: number;
  total_attempts: number;
  average_score_percent: number | null;
  documents_indexed_count: number;
  documents_total_count: number;
  flashcards_total: number;
  flashcards_due: number;
  flashcard_reviews_7d: number;
  tasks_completed_7d: number;
  course_progress: ApiCourseProgressItem[];
  score_trend: ApiScoreTrendPoint[];
  weak_topics: ApiTopicDiagnosticItem[];
  strong_topics: ApiTopicDiagnosticItem[];
  recommendations: ApiLearningPathRecommendation[];
  weekly_activity: ApiStudyActivityDay[];
  recent_attempts: ApiAssessmentAttemptSummary[];
}

export interface ApiDashboardOverview {
  overall_progress_percent: number;
  enrolled_courses_count: number;
  documents_total_count: number;
  documents_indexed_count: number;
  study_streak_days: number;
  due_flashcards_count: number;
  pending_tasks_count: number;
  completed_assessments_count: number;
  average_score_percent: number | null;
  course_progress: ApiCourseProgressItem[];
  weak_topics: ApiTopicDiagnosticItem[];
  strong_topics: ApiTopicDiagnosticItem[];
  recent_assessments: ApiAssessmentAttemptSummary[];
  upcoming_tasks: ApiStudyTask[];
  recommendations: ApiLearningPathRecommendation[];
  recent_conversations: ApiRecentTutorConversation[];
  weekly_activity: ApiStudyActivityDay[];
}

export type MLModelMode =
  | "cold_start"
  | "personal_trajectory"
  | "sklearn_hybrid";
export type MLRiskLevel =
  | "on_track"
  | "borderline"
  | "at_risk"
  | "insufficient_data";
export type RecommendedDifficulty = "easy" | "medium" | "hard";

export interface ApiFeatureAttribution {
  feature: string;
  label: string;
  current_value: number;
  display_value: string;
  impact_points: number;
  direction: "positive" | "negative" | "neutral";
}

export interface ApiMLModelDiagnostics {
  model_mode: MLModelMode;
  model_name: string;
  training_samples: number;
  student_attempts_count: number;
  min_samples_for_global_ml: number;
  validation_mae: number | null;
  validation_rmse: number | null;
  validation_r2: number | null;
  classification_accuracy: number | null;
  trained_at: string | null;
  status_note: string;
}

export interface ApiCoursePrediction {
  course_id: string;
  course_code: string;
  course_title: string;
  predicted_score_percent: number | null;
  lower_bound_percent: number | null;
  upper_bound_percent: number | null;
  pass_probability_percent: number | null;
  risk_level: MLRiskLevel;
  mean_concept_mastery_percent: number;
  attempts_count: number;
  prior_avg_score_percent: number | null;
  score_velocity: number;
  flashcard_retention_percent: number;
  task_completion_percent: number;
  recommended_difficulty: RecommendedDifficulty;
}

export interface ApiScoreTrajectoryPoint {
  label: string;
  timestamp: string;
  course_code: string | null;
  actual_score: number | null;
  predicted_score: number | null;
  lower_bound: number | null;
  upper_bound: number | null;
  is_forecast: boolean;
}

export interface ApiPerformancePrediction {
  predicted_score_percent: number | null;
  lower_bound_percent: number | null;
  upper_bound_percent: number | null;
  pass_probability_percent: number | null;
  risk_level: MLRiskLevel;
  score_velocity: number;
  readiness_baseline_percent: number;
  diagnostics: ApiMLModelDiagnostics;
  feature_attributions: ApiFeatureAttribution[];
  course_predictions: ApiCoursePrediction[];
  trajectory_series: ApiScoreTrajectoryPoint[];
}

export interface ApiConceptMasteryItem {
  id: string | null;
  course_id: string;
  course_code: string;
  topic: string;
  mastery_probability: number;
  decayed_mastery_probability: number;
  mastery_percent: number;
  decayed_mastery_percent: number;
  decay_delta_percent: number;
  confidence_score: number;
  evidence_count: number;
  correct_count: number;
  tutor_struggle_count: number;
  days_since_practiced: number;
  last_practiced_at: string;
  last_source_event: string;
  recommended_difficulty: RecommendedDifficulty;
  status: "mastered" | "developing" | "at_risk" | "decaying";
}

export interface ApiConceptTimelinePoint {
  topic: string;
  course_id: string;
  course_code: string;
  mastery_percent: number;
  decayed_mastery_percent: number;
  evidence_count: number;
  source_event: string;
  recorded_at: string;
}

export interface ApiKnowledgeTracing {
  concepts: ApiConceptMasteryItem[];
  timeline: ApiConceptTimelinePoint[];
  tracked_topics_count: number;
  average_mastery_percent: number;
  decaying_topics_count: number;
}

export interface ApiAdaptivePathItem {
  rank: number;
  urgency_score: number;
  expected_gain_points: number;
  priority: "high" | "medium" | "low";
  category: "assessment" | "flashcards" | "revision" | "planner";
  title: string;
  rationale: string;
  course_id: string | null;
  course_code: string | null;
  topic: string | null;
  recommended_difficulty: RecommendedDifficulty | null;
  page_hint: string | null;
  action_href: string;
  action_label: string;
  suggested_task_title: string | null;
}

export interface WhatIfSimulationPayload {
  course_id?: string | null;
  target_consistency_days_14d: number;
  target_task_completion_percent: number;
  target_flashcard_retention_percent: number;
  target_concept_mastery_percent: number;
  assessment_difficulty: "easy" | "medium" | "hard" | "mixed";
}

export interface ApiWhatIfSimulationResponse {
  baseline_score_percent: number | null;
  simulated_score_percent: number;
  delta_points: number;
  baseline_pass_probability_percent: number | null;
  simulated_pass_probability_percent: number;
  model_mode: MLModelMode;
  feature_changes: ApiFeatureAttribution[];
}

export interface ApiMLOverview {
  prediction: ApiPerformancePrediction;
  knowledge_tracing: ApiKnowledgeTracing;
  adaptive_path: ApiAdaptivePathItem[];
  generated_at: string;
}

export interface ApiRetrainResponse {
  trained: boolean;
  message: string;
  diagnostics: ApiMLModelDiagnostics;
}
