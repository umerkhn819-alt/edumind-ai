# EduMind AI — Frontend Web App (`apps/web`)

Next.js App Router frontend for EduMind AI built with TypeScript, Tailwind CSS, and Lucide icons.

## Features Implemented

- **Authentication & Route Protection**:
  - `/login` and `/register` pages connected to FastAPI (`/api/v1/auth/*`).
  - Cookie-based HttpOnly JWT session persistence via `AuthProvider` (`src/contexts/auth-context.tsx`) and `src/lib/api-client.ts` with automatic `X-CSRF-Token` header handling.
  - Private application routes gated by `AppShell` (`src/components/shell/app-shell.tsx`), redirecting unauthenticated users to `/login?next=...`.
- **Live Student Dashboard (`/`) & My Courses (`/courses`)**:
  - Real-time KPI overview, study streak, due flashcard counts, course progress, upcoming study tasks, recent assessments, weak/strong topics, personalized next actions, and recent AI Tutor conversations backed by `/api/v1/analytics/dashboard`.
  - Full course list, search/ownership filtering, create course, edit course, and delete course workflows backed by Neon PostgreSQL via FastAPI (`/api/v1/courses`).
- **Study Library (`/library`)**:
  - Real upload modal with drag-and-drop, file selection (`.pdf`, `.pptx`, `.docx`), client-side validation, and `XMLHttpRequest` upload progress tracking.
  - Course/status/search filters, paginated document listing, live polling for extraction & embedding jobs, document detail & extracted chunk preview modal, manual retry/vector-indexing triggers, and delete confirmation.
- **AI Academic Tutor (`/tutor`)**:
  - Course-specific grounded conversations persisted in Neon PostgreSQL (`tutorApi`).
  - Streaming Server-Sent Events (SSE) answers from Gemini (`gemini-2.5-flash`), expandable inline source citations (filename, page/slide number, heading, excerpt, relevance score), optional per-document retrieval scoping, grounding readiness panel, and `Socratic | Detailed | Exam Prep` tutoring modes.
- **Exams & Quizzes (`/exams`)**:
  - Course/document/topic/difficulty/question-type/timer configurator generating grounded assessments via RAG + Gemini structured outputs.
  - Interactive exam runner with question navigation pills, mark-for-review flags, draft auto-save/recovery, live countdown timer with auto-submission on expiry, and post-submission answer key, explanations, topic breakdowns, and source citations.
- **Flashcards & Spaced Repetition (`/flashcards`)**:
  - Manual and AI-generated course flashcards scheduled via FSRS (`fsrs`), with due-only filtering and interactive recall rating sessions (`Again`, `Hard`, `Good`, `Easy`).
- **Study Planner (`/planner`)**:
  - Study plan CRUD, daily/weekly goals, task completion tracking, overdue alerts, and data-driven adaptive recommendations.
- **Learning Analytics (`/progress`) & Settings (`/settings`)**:
  - Live analytics visualizations (`analyticsApi.overview()`), weak topic detection, personalized learning paths, and persisted student preferences (`PATCH /api/v1/auth/me`).

## Environment Setup

1. Install dependencies:
   ```bash
   cd apps/web
   pnpm install
   ```

2. Configure environment variables:
   ```bash
   cp .env.example .env
   ```
   Ensure `NEXT_PUBLIC_API_URL` points to your running FastAPI server (default: `http://localhost:8000`).

## Development & Verification Commands

- **Start development server** (requires FastAPI backend running on port `8000`):
  ```bash
  pnpm dev
  ```
  Open [http://localhost:3000](http://localhost:3000).

- **Run ESLint**:
  ```bash
  pnpm run lint
  ```

- **Run frontend tests (Vitest + React Testing Library)**:
  ```bash
  pnpm run test
  ```

- **Run production build & TypeScript check**:
  ```bash
  pnpm run build
  ```
