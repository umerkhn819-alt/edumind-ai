import type {
  ApiAnalyticsOverview,
  ApiAssessmentAttemptActive,
  ApiAssessmentAttemptDetail,
  ApiAssessmentDetail,
  ApiAssessmentListResponse,
  ApiCitationSource,
  ApiCourse,
  ApiCourseEmbeddingTriggerResponse,
  ApiCourseSourcesSummary,
  ApiDashboardOverview,
  ApiDocument,
  ApiDocumentDetail,
  ApiDocumentListResponse,
  ApiDocumentProcessingStatusResponse,
  ApiEnrollment,
  ApiFlashcard,
  ApiFlashcardListResponse,
  ApiFlashcardReviewResponse,
  ApiKnowledgeTracing,
  ApiMLOverview,
  ApiPerformancePrediction,
  ApiPlannerOverview,
  ApiRetrainResponse,
  ApiStudyPlan,
  ApiStudyTask,
  ApiTutorConversation,
  ApiTutorConversationDetail,
  ApiTutorMessage,
  ApiUser,
  ApiWhatIfSimulationResponse,
  AssessmentGeneratePayload,
  AuthResponse,
  CourseCreatePayload,
  CourseUpdatePayload,
  TaskPriority,
  TaskStatus,
  TutorMode,
  UserPreferencesUpdatePayload,
  WhatIfSimulationPayload,
} from "@/types/api";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"
).replace(/\/+$/, "");

let inMemoryCsrfToken: string | null = null;

export function setCsrfToken(token: string | null): void {
  inMemoryCsrfToken = token;
}

export function getCsrfToken(): string | null {
  if (inMemoryCsrfToken) {
    return inMemoryCsrfToken;
  }
  if (typeof document !== "undefined") {
    const match = document.cookie.match(/(?:^|;\s*)edumind_csrf_token=([^;]+)/);
    if (match && match[1]) {
      return decodeURIComponent(match[1]);
    }
  }
  return null;
}

export class ApiClientError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiClientError";
    this.status = status;
    this.detail = detail;
  }
}

function extractErrorMessage(payload: unknown, fallback: string): string {
  if (payload && typeof payload === "object" && "detail" in payload) {
    const detail = (payload as { detail: unknown }).detail;
    if (typeof detail === "string") {
      return detail;
    }
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0];
      if (first && typeof first === "object" && "msg" in first) {
        return String((first as { msg: unknown }).msg);
      }
    }
  }
  return fallback;
}

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const method = (options.method || "GET").toUpperCase();
  const headers = new Headers(options.headers);

  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }

  if (MUTATING_METHODS.has(method)) {
    const csrf = getCsrfToken();
    if (csrf) {
      headers.set("X-CSRF-Token", csrf);
    }
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    method,
    headers,
    credentials: "include",
  });

  const responseCsrf = response.headers.get("X-CSRF-Token");
  if (responseCsrf) {
    setCsrfToken(responseCsrf);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let data: unknown = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    data = await response.json();
  }

  if (!response.ok) {
    const message = extractErrorMessage(
      data,
      `Request failed with status ${response.status}.`
    );
    throw new ApiClientError(response.status, message);
  }

  return data as T;
}

export const authApi = {
  register: async (payload: {
    email: string;
    full_name: string;
    password: string;
  }): Promise<AuthResponse> => {
    const res = await apiRequest<AuthResponse>("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    setCsrfToken(res.csrf_token);
    return res;
  },

  login: async (payload: {
    email: string;
    password: string;
  }): Promise<AuthResponse> => {
    const res = await apiRequest<AuthResponse>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    setCsrfToken(res.csrf_token);
    return res;
  },

  logout: async (): Promise<{ message: string }> => {
    const res = await apiRequest<{ message: string }>("/api/v1/auth/logout", {
      method: "POST",
    });
    setCsrfToken(null);
    return res;
  },

  me: (): Promise<ApiUser> => {
    return apiRequest<ApiUser>("/api/v1/auth/me", {
      method: "GET",
    });
  },

  updateMe: (payload: UserPreferencesUpdatePayload): Promise<ApiUser> => {
    return apiRequest<ApiUser>("/api/v1/auth/me", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },
};

export const coursesApi = {
  list: (): Promise<ApiCourse[]> => {
    return apiRequest<ApiCourse[]>("/api/v1/courses", { method: "GET" });
  },

  get: (courseId: string): Promise<ApiCourse> => {
    return apiRequest<ApiCourse>(`/api/v1/courses/${courseId}`, {
      method: "GET",
    });
  },

  create: (payload: CourseCreatePayload): Promise<ApiCourse> => {
    return apiRequest<ApiCourse>("/api/v1/courses", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  update: (
    courseId: string,
    payload: CourseUpdatePayload
  ): Promise<ApiCourse> => {
    return apiRequest<ApiCourse>(`/api/v1/courses/${courseId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  delete: (courseId: string): Promise<void> => {
    return apiRequest<void>(`/api/v1/courses/${courseId}`, {
      method: "DELETE",
    });
  },

  enroll: (courseId: string): Promise<ApiEnrollment> => {
    return apiRequest<ApiEnrollment>("/api/v1/enrollments", {
      method: "POST",
      body: JSON.stringify({ course_id: courseId }),
    });
  },

  listEnrollments: (): Promise<ApiEnrollment[]> => {
    return apiRequest<ApiEnrollment[]>("/api/v1/enrollments", {
      method: "GET",
    });
  },

  unenroll: (courseId: string): Promise<void> => {
    return apiRequest<void>(`/api/v1/enrollments/${courseId}`, {
      method: "DELETE",
    });
  },
};

export const documentsApi = {
  list: (params?: {
    courseId?: string;
    processingStatus?: string;
    limit?: number;
    offset?: number;
  }): Promise<ApiDocumentListResponse> => {
    const query = new URLSearchParams();
    if (params?.courseId) {
      query.set("course_id", params.courseId);
    }
    if (params?.processingStatus) {
      query.set("processing_status", params.processingStatus);
    }
    if (params?.limit !== undefined) {
      query.set("limit", String(params.limit));
    }
    if (params?.offset !== undefined) {
      query.set("offset", String(params.offset));
    }
    const qs = query.toString();
    return apiRequest<ApiDocumentListResponse>(
      `/api/v1/documents${qs ? `?${qs}` : ""}`,
      { method: "GET" }
    );
  },

  listByCourse: (
    courseId: string,
    params?: {
      processingStatus?: string;
      limit?: number;
      offset?: number;
    }
  ): Promise<ApiDocumentListResponse> => {
    const query = new URLSearchParams();
    if (params?.processingStatus) {
      query.set("processing_status", params.processingStatus);
    }
    if (params?.limit !== undefined) {
      query.set("limit", String(params.limit));
    }
    if (params?.offset !== undefined) {
      query.set("offset", String(params.offset));
    }
    const qs = query.toString();
    return apiRequest<ApiDocumentListResponse>(
      `/api/v1/courses/${courseId}/documents${qs ? `?${qs}` : ""}`,
      { method: "GET" }
    );
  },

  get: (documentId: string): Promise<ApiDocumentDetail> => {
    return apiRequest<ApiDocumentDetail>(`/api/v1/documents/${documentId}`, {
      method: "GET",
    });
  },

  status: (documentId: string): Promise<ApiDocumentProcessingStatusResponse> => {
    return apiRequest<ApiDocumentProcessingStatusResponse>(
      `/api/v1/documents/${documentId}/status`,
      { method: "GET" }
    );
  },

  retryProcessing: (
    documentId: string
  ): Promise<ApiDocumentProcessingStatusResponse> => {
    return apiRequest<ApiDocumentProcessingStatusResponse>(
      `/api/v1/documents/${documentId}/process`,
      { method: "POST" }
    );
  },

  delete: (documentId: string): Promise<void> => {
    return apiRequest<void>(`/api/v1/documents/${documentId}`, {
      method: "DELETE",
    });
  },

  embedDocument: (
    documentId: string,
    force = false
  ): Promise<ApiDocumentProcessingStatusResponse> => {
    const qs = force ? "?force=true" : "";
    return apiRequest<ApiDocumentProcessingStatusResponse>(
      `/api/v1/documents/${documentId}/embed${qs}`,
      { method: "POST" }
    );
  },

  embedCourse: (
    courseId: string,
    force = false
  ): Promise<ApiCourseEmbeddingTriggerResponse> => {
    const qs = force ? "?force=true" : "";
    return apiRequest<ApiCourseEmbeddingTriggerResponse>(
      `/api/v1/courses/${courseId}/embed${qs}`,
      { method: "POST" }
    );
  },

  upload: (
    courseId: string,
    file: File,
    onProgress?: (percent: number) => void
  ): Promise<ApiDocument> => {
    const formData = new FormData();
    formData.append("file", file);

    if (typeof XMLHttpRequest === "undefined") {
      return apiRequest<ApiDocument>(`/api/v1/courses/${courseId}/documents`, {
        method: "POST",
        body: formData,
      });
    }

    return new Promise<ApiDocument>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${API_BASE_URL}/api/v1/courses/${courseId}/documents`);
      xhr.withCredentials = true;

      const csrf = getCsrfToken();
      if (csrf) {
        xhr.setRequestHeader("X-CSRF-Token", csrf);
      }

      if (onProgress && xhr.upload) {
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable && event.total > 0) {
            onProgress(Math.round((event.loaded / event.total) * 100));
          }
        };
      }

      xhr.onload = () => {
        const responseCsrf = xhr.getResponseHeader("X-CSRF-Token");
        if (responseCsrf) {
          setCsrfToken(responseCsrf);
        }

        let parsed: unknown = null;
        try {
          if (xhr.responseText) {
            parsed = JSON.parse(xhr.responseText);
          }
        } catch {
          parsed = null;
        }

        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(parsed as ApiDocument);
        } else {
          const message = extractErrorMessage(
            parsed,
            `Upload failed with status ${xhr.status}.`
          );
          reject(new ApiClientError(xhr.status, message));
        }
      };

      xhr.onerror = () => {
        reject(
          new ApiClientError(
            0,
            "Network error during file upload. Please check your connection."
          )
        );
      };

      xhr.send(formData);
    });
  },
};

export interface TutorStreamHandlers {
  onCitations?: (citations: ApiCitationSource[], grounded: boolean) => void;
  onDelta?: (text: string) => void;
  onDone?: (payload: {
    conversation_id: string;
    conversation_title: string;
    user_message: ApiTutorMessage;
    assistant_message: ApiTutorMessage;
  }) => void;
}

export const tutorApi = {
  getCourseSources: (courseId: string): Promise<ApiCourseSourcesSummary> => {
    return apiRequest<ApiCourseSourcesSummary>(
      `/api/v1/tutor/courses/${courseId}/sources`,
      { method: "GET" }
    );
  },

  listConversations: (courseId?: string): Promise<ApiTutorConversation[]> => {
    const qs = courseId ? `?course_id=${encodeURIComponent(courseId)}` : "";
    return apiRequest<ApiTutorConversation[]>(
      `/api/v1/tutor/conversations${qs}`,
      { method: "GET" }
    );
  },

  createConversation: (payload: {
    course_id: string;
    title?: string;
    tutor_mode?: TutorMode;
  }): Promise<ApiTutorConversation> => {
    return apiRequest<ApiTutorConversation>("/api/v1/tutor/conversations", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  getConversation: (
    conversationId: string
  ): Promise<ApiTutorConversationDetail> => {
    return apiRequest<ApiTutorConversationDetail>(
      `/api/v1/tutor/conversations/${conversationId}`,
      { method: "GET" }
    );
  },

  deleteConversation: (conversationId: string): Promise<void> => {
    return apiRequest<void>(`/api/v1/tutor/conversations/${conversationId}`, {
      method: "DELETE",
    });
  },

  streamMessage: async (
    conversationId: string,
    payload: {
      message: string;
      document_ids?: string[];
      top_k?: number;
      tutor_mode?: TutorMode;
    },
    handlers: TutorStreamHandlers,
    signal?: AbortSignal
  ): Promise<void> => {
    const headers = new Headers({
      "Content-Type": "application/json",
    });
    const csrf = getCsrfToken();
    if (csrf) {
      headers.set("X-CSRF-Token", csrf);
    }

    const response = await fetch(
      `${API_BASE_URL}/api/v1/tutor/conversations/${conversationId}/messages`,
      {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        credentials: "include",
        signal,
      }
    );

    const responseCsrf = response.headers.get("X-CSRF-Token");
    if (responseCsrf) {
      setCsrfToken(responseCsrf);
    }

    if (!response.ok) {
      let errData: unknown = null;
      try {
        errData = await response.json();
      } catch {
        errData = null;
      }
      throw new ApiClientError(
        response.status,
        extractErrorMessage(
          errData,
          `Tutor request failed with status ${response.status}.`
        )
      );
    }

    if (!response.body) {
      throw new ApiClientError(500, "Streaming response body was unavailable.");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    const dispatchBlock = (block: string) => {
      const trimmed = block.trim();
      if (!trimmed) {
        return;
      }
      let eventName = "message";
      const dataLines: string[] = [];
      for (const line of trimmed.split(/\r?\n/)) {
        if (line.startsWith("event:")) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trim());
        }
      }
      if (dataLines.length === 0) {
        return;
      }
      const parsed = JSON.parse(dataLines.join("\n")) as Record<string, unknown>;
      if (eventName === "citations") {
        handlers.onCitations?.(
          (parsed.citations as ApiCitationSource[]) || [],
          Boolean(parsed.grounded)
        );
      } else if (eventName === "delta") {
        handlers.onDelta?.(String(parsed.text || ""));
      } else if (eventName === "done") {
        handlers.onDone?.(
          parsed as {
            conversation_id: string;
            conversation_title: string;
            user_message: ApiTutorMessage;
            assistant_message: ApiTutorMessage;
          }
        );
      } else if (eventName === "error") {
        throw new ApiClientError(
          Number(parsed.status || 502),
          String(parsed.detail || "AI generation error.")
        );
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      let separatorIdx = buffer.indexOf("\n\n");
      while (separatorIdx !== -1) {
        const block = buffer.slice(0, separatorIdx);
        buffer = buffer.slice(separatorIdx + 2);
        dispatchBlock(block);
        separatorIdx = buffer.indexOf("\n\n");
      }
    }

    if (buffer.trim()) {
      dispatchBlock(buffer);
    }
  },
};

export const assessmentsApi = {
  list: (courseId?: string): Promise<ApiAssessmentListResponse> => {
    const query = courseId ? `?course_id=${encodeURIComponent(courseId)}` : "";
    return apiRequest<ApiAssessmentListResponse>(`/api/v1/assessments${query}`, {
      method: "GET",
    });
  },

  get: (assessmentId: string): Promise<ApiAssessmentDetail> => {
    return apiRequest<ApiAssessmentDetail>(`/api/v1/assessments/${assessmentId}`, {
      method: "GET",
    });
  },

  generate: (payload: AssessmentGeneratePayload): Promise<ApiAssessmentDetail> => {
    return apiRequest<ApiAssessmentDetail>("/api/v1/assessments/generate", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  delete: (assessmentId: string): Promise<void> => {
    return apiRequest<void>(`/api/v1/assessments/${assessmentId}`, {
      method: "DELETE",
    });
  },

  startOrResumeAttempt: (
    assessmentId: string
  ): Promise<ApiAssessmentAttemptActive> => {
    return apiRequest<ApiAssessmentAttemptActive>(
      `/api/v1/assessments/${assessmentId}/attempts`,
      { method: "POST" }
    );
  },

  getAttempt: (
    attemptId: string
  ): Promise<ApiAssessmentAttemptActive | ApiAssessmentAttemptDetail> => {
    return apiRequest<ApiAssessmentAttemptActive | ApiAssessmentAttemptDetail>(
      `/api/v1/assessments/attempts/${attemptId}`,
      { method: "GET" }
    );
  },

  saveAttemptDraft: (
    attemptId: string,
    payload: { answers: Record<string, string>; flagged_question_ids: string[] }
  ): Promise<ApiAssessmentAttemptActive> => {
    return apiRequest<ApiAssessmentAttemptActive>(
      `/api/v1/assessments/attempts/${attemptId}/draft`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    );
  },

  submitAttempt: (
    attemptId: string,
    payload: {
      answers: Record<string, string>;
      flagged_question_ids: string[];
      timed_out?: boolean;
    }
  ): Promise<ApiAssessmentAttemptDetail> => {
    return apiRequest<ApiAssessmentAttemptDetail>(
      `/api/v1/assessments/attempts/${attemptId}/submit`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },
};

export const plannerApi = {
  overview: (): Promise<ApiPlannerOverview> => {
    return apiRequest<ApiPlannerOverview>("/api/v1/planner", { method: "GET" });
  },

  createPlan: (payload: {
    title: string;
    course_id?: string | null;
    goal_summary?: string | null;
    target_date?: string | null;
    daily_target_minutes?: number;
    weekly_target_hours?: number;
  }): Promise<ApiStudyPlan> => {
    return apiRequest<ApiStudyPlan>("/api/v1/planner/plans", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updatePlan: (
    planId: string,
    payload: {
      title?: string;
      course_id?: string | null;
      goal_summary?: string | null;
      target_date?: string | null;
      daily_target_minutes?: number;
      weekly_target_hours?: number;
      is_active?: boolean;
    }
  ): Promise<ApiStudyPlan> => {
    return apiRequest<ApiStudyPlan>(`/api/v1/planner/plans/${planId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  deletePlan: (planId: string): Promise<void> => {
    return apiRequest<void>(`/api/v1/planner/plans/${planId}`, {
      method: "DELETE",
    });
  },

  createTask: (
    planId: string,
    payload: {
      title: string;
      description?: string | null;
      topic?: string | null;
      course_id?: string | null;
      due_date?: string | null;
      estimated_minutes?: number;
      priority?: TaskPriority;
    }
  ): Promise<ApiStudyTask> => {
    return apiRequest<ApiStudyTask>(`/api/v1/planner/plans/${planId}/tasks`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateTask: (
    taskId: string,
    payload: {
      title?: string;
      description?: string | null;
      topic?: string | null;
      due_date?: string | null;
      estimated_minutes?: number;
      priority?: TaskPriority;
      status?: TaskStatus;
    }
  ): Promise<ApiStudyTask> => {
    return apiRequest<ApiStudyTask>(`/api/v1/planner/tasks/${taskId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  deleteTask: (taskId: string): Promise<void> => {
    return apiRequest<void>(`/api/v1/planner/tasks/${taskId}`, {
      method: "DELETE",
    });
  },
};

export const flashcardsApi = {
  list: (params?: {
    courseId?: string;
    dueOnly?: boolean;
  }): Promise<ApiFlashcardListResponse> => {
    const search = new URLSearchParams();
    if (params?.courseId) {
      search.set("course_id", params.courseId);
    }
    if (params?.dueOnly) {
      search.set("due_only", "true");
    }
    const qs = search.toString();
    return apiRequest<ApiFlashcardListResponse>(
      `/api/v1/flashcards${qs ? `?${qs}` : ""}`,
      { method: "GET" }
    );
  },

  create: (payload: {
    course_id: string;
    document_id?: string | null;
    topic: string;
    front_question: string;
    back_answer: string;
    source_reference?: string | null;
  }): Promise<ApiFlashcard> => {
    return apiRequest<ApiFlashcard>("/api/v1/flashcards", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  generate: (payload: {
    course_id: string;
    document_ids?: string[] | null;
    topic?: string | null;
    count?: number;
  }): Promise<ApiFlashcardListResponse> => {
    return apiRequest<ApiFlashcardListResponse>("/api/v1/flashcards/generate", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  update: (
    flashcardId: string,
    payload: {
      topic?: string;
      front_question?: string;
      back_answer?: string;
      source_reference?: string | null;
    }
  ): Promise<ApiFlashcard> => {
    return apiRequest<ApiFlashcard>(`/api/v1/flashcards/${flashcardId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  delete: (flashcardId: string): Promise<void> => {
    return apiRequest<void>(`/api/v1/flashcards/${flashcardId}`, {
      method: "DELETE",
    });
  },

  review: (
    flashcardId: string,
    rating: 1 | 2 | 3 | 4
  ): Promise<ApiFlashcardReviewResponse> => {
    return apiRequest<ApiFlashcardReviewResponse>(
      `/api/v1/flashcards/${flashcardId}/review`,
      {
        method: "POST",
        body: JSON.stringify({ rating }),
      }
    );
  },
};

export const analyticsApi = {
  overview: (): Promise<ApiAnalyticsOverview> => {
    return apiRequest<ApiAnalyticsOverview>("/api/v1/analytics/overview", {
      method: "GET",
    });
  },

  dashboard: (): Promise<ApiDashboardOverview> => {
    return apiRequest<ApiDashboardOverview>("/api/v1/analytics/dashboard", {
      method: "GET",
    });
  },
};

export const mlApi = {
  overview: (courseId?: string): Promise<ApiMLOverview> => {
    const q = courseId ? `?course_id=${encodeURIComponent(courseId)}` : "";
    return apiRequest<ApiMLOverview>(`/api/v1/ml/overview${q}`, {
      method: "GET",
    });
  },

  predictions: (courseId?: string): Promise<ApiPerformancePrediction> => {
    const q = courseId ? `?course_id=${encodeURIComponent(courseId)}` : "";
    return apiRequest<ApiPerformancePrediction>(
      `/api/v1/ml/predictions${q}`,
      { method: "GET" }
    );
  },

  knowledgeTracing: (params?: {
    courseId?: string;
    topic?: string;
  }): Promise<ApiKnowledgeTracing> => {
    const search = new URLSearchParams();
    if (params?.courseId) search.set("course_id", params.courseId);
    if (params?.topic) search.set("topic", params.topic);
    const qs = search.toString();
    return apiRequest<ApiKnowledgeTracing>(
      `/api/v1/ml/knowledge-tracing${qs ? `?${qs}` : ""}`,
      { method: "GET" }
    );
  },

  simulate: (
    payload: WhatIfSimulationPayload
  ): Promise<ApiWhatIfSimulationResponse> => {
    return apiRequest<ApiWhatIfSimulationResponse>("/api/v1/ml/simulate", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  retrain: (): Promise<ApiRetrainResponse> => {
    return apiRequest<ApiRetrainResponse>("/api/v1/ml/retrain", {
      method: "POST",
    });
  },
};
