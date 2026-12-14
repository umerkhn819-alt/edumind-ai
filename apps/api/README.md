# EduMind AI — Backend API (`apps/api`)

FastAPI backend service powering EduMind AI's course management, document RAG, and academic tutoring.

## Architecture & Technology Stack

- **Framework**: FastAPI (Python 3.12)
- **Dependency Management**: [uv](https://docs.astral.sh/uv/)
- **Configuration**: Pydantic Settings (`pydantic-settings`)
- **Authentication & Security**: Argon2id (`argon2-cffi`), JWT (`pyjwt`), HttpOnly cookies + double-submit CSRF protection
- **ORM & Database**: SQLAlchemy 2 (Declarative Mappings) with `psycopg` (v3)
- **Vector Search**: `pgvector` extension (768-dim embeddings for Gemini & Sentence Transformers)
- **Migrations**: Alembic
- **Testing**: pytest (separated unit & integration suites) & HTTPX
- **Target Database**: Cloud-hosted PostgreSQL with `pgvector` extension (Neon Serverless — Non-Supabase)

---

## Authentication, Security & API Endpoints

### Security Decisions
- **Password Hashing**: Passwords are hashed using **Argon2id** via `argon2-cffi` with automatic rehash support on login. Plaintext passwords or password hashes are never returned in API responses (`UserPublic`).
- **Timing-Safe Login & Email Normalization**: Emails are trimmed and lowercased (`strip().lower()`). Missing-user login attempts execute a constant-time dummy Argon2 verification to mitigate user enumeration via timing side-channels.
- **Browser Auth Transport (HttpOnly JWT + CSRF Double-Submit)**:
  - Browser clients receive the JWT in an **`HttpOnly`** cookie (`edumind_access_token`) so JavaScript cannot read the credential (XSS mitigation).
  - A companion non-HttpOnly **`edumind_csrf_token`** cookie and `X-CSRF-Token` response header are issued alongside it. All cookie-authenticated state-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) verify that the `X-CSRF-Token` request header matches the CSRF cookie using constant-time comparison (`hmac.compare_digest`).
  - `Authorization: Bearer <token>` header authentication is also supported for API clients and automated tests.
- **CORS**: Restricted to configured `BACKEND_CORS_ORIGINS` (`http://localhost:3000`, `http://127.0.0.1:3000` by default) with `allow_credentials=True` and `X-CSRF-Token` exposed.
- **Authorization**: Course mutations (`PATCH`, `DELETE`) enforce strict `course.owner_id == current_user.id` ownership checks; course reads (`GET`) require ownership or active enrollment. Client-supplied `owner_id` values are never accepted.

### Implemented Endpoints

- **Health**:
  - `GET /health` — Shallow process liveness check
  - `GET /api/v1/health` — Database connectivity verification
- **Authentication (`/api/v1/auth`)**:
  - `POST /api/v1/auth/register` — Register student (`201 Created`, `409 Conflict` on duplicate email)
  - `POST /api/v1/auth/login` — Authenticate student (`200 OK`, sets JWT & CSRF cookies)
  - `POST /api/v1/auth/logout` — Clear auth & CSRF cookies (`200 OK`, CSRF-enforced for cookie auth)
  - `GET /api/v1/auth/me` — Return authenticated student profile (`UserPublic`)
  - `PATCH /api/v1/auth/me` — Update student profile, study targets, and default tutor mode (`UserPublic`)
- **Courses (`/api/v1/courses`)**:
  - `POST /api/v1/courses` — Create course owned by current user & auto-enroll owner (`201 Created`)
  - `GET /api/v1/courses` — List courses owned by or enrolled in by current user
  - `GET /api/v1/courses/{course_id}` — Get course details (owner or enrolled only)
  - `PATCH /api/v1/courses/{course_id}` — Update course (owner only)
  - `DELETE /api/v1/courses/{course_id}` — Delete course (owner only, `204 No Content`)
- **Enrollments (`/api/v1/enrollments`)**:
  - `POST /api/v1/enrollments` — Enroll current user in a course (`201 Created`, `409 Conflict` on duplicate)
  - `GET /api/v1/enrollments` — List current user's enrollments
  - `DELETE /api/v1/enrollments/{course_id}` — Unenroll current user (`204 No Content`)
- **Documents & Processing (`/api/v1/courses/{course_id}/documents`, `/api/v1/documents`)**:
  - `POST /api/v1/courses/{course_id}/documents` — Upload PDF, PPTX, or DOCX to cloud storage (`Cloudflare R2`), create `Document` + `ProcessingJob`, and schedule background extraction (`201 Created`, owner only)
  - `GET /api/v1/courses/{course_id}/documents` — Paginated document list for a course (owner or enrolled)
  - `GET /api/v1/documents` — Paginated Study Library list across accessible courses
  - `GET /api/v1/documents/{document_id}` — Retrieve metadata, processing jobs, and extracted chunk previews
  - `GET /api/v1/documents/{document_id}/status` — Poll processing status and job diagnostics
  - `POST /api/v1/documents/{document_id}/process` — Trigger or retry document parsing (`202 Accepted`, owner only)
  - `POST /api/v1/documents/{document_id}/embed` — Generate or backfill 768-dim embeddings for a document (`202 Accepted`, owner only)
  - `POST /api/v1/courses/{course_id}/embed` — Queue embeddings for all extracted documents in a course (`202 Accepted`, owner only)
  - `DELETE /api/v1/documents/{document_id}` — Delete object from cloud storage and cascade-delete DB records (`204 No Content`, owner only)
- **AI Tutor & RAG (`/api/v1/tutor`)**:
  - `GET /api/v1/tutor/courses/{course_id}/sources` — Grounding source readiness, chunk/embedding counts, and document list
  - `GET /api/v1/tutor/conversations` — List authenticated student's persisted tutor conversations
  - `POST /api/v1/tutor/conversations` — Create a course-scoped AI Tutor conversation (`201 Created`)
  - `GET /api/v1/tutor/conversations/{conversation_id}` — Retrieve persisted messages and verified source citations
  - `POST /api/v1/tutor/conversations/{conversation_id}/messages` — Run hybrid pgvector + PostgreSQL FTS retrieval, stream grounded Gemini response via SSE (`citations`, `delta`, `done`), and persist turn
  - `DELETE /api/v1/tutor/conversations/{conversation_id}` — Delete conversation (`204 No Content`, owner only)
- **Assessments & Examinations (`/api/v1/assessments`)**:
  - `POST /api/v1/assessments/generate` — Generate course/document/topic-grounded questions (`mcq`, `true_false`, `short_answer`, `conceptual`, `scenario`) via Gemini structured JSON (`201 Created`)
  - `GET /api/v1/assessments` — List assessments owned by the student
  - `GET /api/v1/assessments/{assessment_id}` — Get student-safe questions (without answer keys) and attempt history
  - `DELETE /api/v1/assessments/{assessment_id}` — Delete an assessment (`204 No Content`)
  - `POST /api/v1/assessments/{assessment_id}/attempts` — Start a new attempt or resume an active in-progress attempt (`201 Created`)
  - `GET /api/v1/assessments/attempts/{attempt_id}` — Fetch active attempt state (auto-submitting if expired) or graded report
  - `PATCH /api/v1/assessments/attempts/{attempt_id}/draft` — Persist draft answers & review flags across reloads
  - `POST /api/v1/assessments/attempts/{attempt_id}/submit` — Submit answers for deterministic objective + AI rubric grading and reveal feedback & citations
- **Study Planner (`/api/v1/planner`)**:
  - `GET /api/v1/planner` — Retrieve study plans, tasks, and adaptive recommendations
  - `POST /api/v1/planner/plans`, `PATCH /api/v1/planner/plans/{plan_id}`, `DELETE /api/v1/planner/plans/{plan_id}` — Study plan lifecycle
  - `POST /api/v1/planner/plans/{plan_id}/tasks`, `PATCH /api/v1/planner/tasks/{task_id}`, `DELETE /api/v1/planner/tasks/{task_id}` — Task scheduling & completion tracking
- **Flashcards & Spaced Repetition (`/api/v1/flashcards`)**:
  - `GET /api/v1/flashcards` — List flashcards with `course_id` and `due_only` filters
  - `POST /api/v1/flashcards` — Create a manual flashcard initialized for FSRS scheduling (`201 Created`)
  - `POST /api/v1/flashcards/generate` — Generate grounded flashcards from course excerpts (`201 Created`)
  - `PATCH /api/v1/flashcards/{flashcard_id}`, `DELETE /api/v1/flashcards/{flashcard_id}` — Edit/delete flashcards
  - `POST /api/v1/flashcards/{flashcard_id}/review` — Record FSRS recall rating (`1=Again`..`4=Easy`) and schedule next due interval
- **Learning Analytics & Dashboard (`/api/v1/analytics`)**:
  - `GET /api/v1/analytics/overview` — Live course mastery, score trends, weak/strong topic detection, and personalized learning paths
  - `GET /api/v1/analytics/dashboard` — Aggregated student dashboard KPIs, upcoming tasks, recent assessments, and tutor sessions

### Document Processing, Cloud Storage & RAG Architecture
- **Parsers**: Lightweight CPU-only extractors (`pypdf` for PDF, `python-pptx` for PPTX, `python-docx` for DOCX) keep memory requirements low while preserving page numbers, slide numbers, and headings. Scanned image-only PDFs fail explicitly (OCR is not enabled).
- **Cloud Storage**: `boto3` S3-compatible client targeting Cloudflare R2 (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`). Unit tests run against mocked storage; live R2 integration tests verify real upload/download/delete against Cloudflare R2.
- **Embeddings & LLM (`google-genai`)**: Uses Google Gemini API (`GEMINI_API_KEY`) with `gemini-embedding-001` (`output_dimensionality=768` matching `document_chunks.embedding Vector(768)`) and `gemini-2.5-flash` for streaming grounded answers.
- **Hybrid Retrieval**: Combines pgvector cosine distance (`<=>` with HNSW index) and PostgreSQL `tsvector`/`ts_rank_cd` (GIN index) via Reciprocal Rank Fusion (RRF), strictly scoped to courses owned by or enrolled in by the authenticated student.
- **Background Execution**: Extraction and auto-embedding run asynchronously via FastAPI `BackgroundTasks` after upload returns. This keeps requests responsive without Redis/Celery overhead, though it is an in-process worker and **not a durable distributed queue across server restarts** (`POST /api/v1/documents/{id}/process` and `POST /api/v1/documents/{id}/embed` allow manual recovery).

---

## Database Models & Schema

The initial relational schema comprises 6 core production-conscious models with UUID identifiers and cascading referential integrity:

1. **`User` (`users`)**:
   - UUID PK, unique indexed email, full name, password hash field, active flag, timestamps.
   - One-to-many relationship with owned courses and student enrollments.
2. **`Course` (`courses`)**:
   - UUID PK, title, course code (indexed), description, owner FK (`users.id` with cascade delete), timestamps.
   - One-to-many relationship with enrollments and uploaded documents.
3. **`Enrollment` (`enrollments`)**:
   - UUID PK, user FK, course FK, enrolled_at timestamp.
   - Unique constraint: `uq_enrollment_user_course(user_id, course_id)`.
4. **`Document` (`documents`)**:
   - UUID PK, course FK, uploaded filename, storage object key (`storage_key`, unique, indexed for cloud object storage), MIME type, file size bytes, processing status, page count, timestamps.
   - Raw binary files are stored in cloud object storage (e.g. Cloudflare R2 / AWS S3); only object keys and metadata are stored in PostgreSQL.
5. **`DocumentChunk` (`document_chunks`)**:
   - UUID PK, document FK, chunk index, extracted text, page number, metadata JSONB.
   - `embedding`: 768-dimensional `Vector(768)` column using `pgvector` for semantic search.
   - Unique constraint: `uq_document_chunk_index(document_id, chunk_index)`.
6. **`ProcessingJob` (`processing_jobs`)**:
   - UUID PK, document FK, job type (e.g. `DOCLING_PARSE`, `EMBEDDING_GENERATE`), status, error details, started_at, completed_at, timestamps.

---

## Directory Structure

```
apps/api/
├── alembic/                     # Database migration scripts
│   ├── versions/
│   │   └── be700d0e07e6_create_initial_schema.py
│   ├── env.py                   # Dynamic DB URL injection from app settings
│   └── script.py.mako           # Migration template with pgvector support
├── app/
│   ├── api/
│   │   └── v1/
│   │       ├── endpoints/
│   │       │   └── health.py    # GET /api/v1/health (component connectivity)
│   │       └── router.py        # Central v1 API router
│   ├── core/
│   │   └── config.py            # Pydantic Settings configuration
│   ├── db/
│   │   ├── base.py              # Base declarative import hub for Alembic
│   │   └── session.py           # Engine & SessionLocal lifecycle
│   ├── models/                  # SQLAlchemy 2 models
│   │   ├── base.py              # DeclarativeBase & TimestampMixin
│   │   ├── user.py              # User model
│   │   ├── course.py            # Course & Enrollment models
│   │   └── document.py          # Document, DocumentChunk & ProcessingJob models
│   ├── schemas/
│   │   └── health.py            # Health check Pydantic schemas
│   ├── services/                # Business logic services (extensible)
│   └── main.py                  # FastAPI application entrypoint & middleware
├── tests/                       # Automated test suite
│   ├── conftest.py              # Test fixtures
│   ├── test_health.py           # Health endpoint unit tests
│   ├── test_models_unit.py      # Offline model metadata & constraint unit tests
│   └── test_database_integration.py  # Live Neon integration tests
├── .env.example                 # Environment variables template
├── alembic.ini                  # Alembic configuration
├── pyproject.toml               # Project dependencies and tool configurations
└── README.md
```

---

## Setup & Migration Instructions

1. **Install dependencies and create virtual environment**:
   ```bash
   cd apps/api
   uv sync
   ```

2. **Configure environment variables**:
   ```bash
   cp .env.example .env
   ```
   Configure `DATABASE_URL` with your Neon PostgreSQL connection string (`postgresql+psycopg://...`).

3. **Apply database migrations**:
   ```bash
   uv run alembic upgrade head
   ```

4. **Verify migration head**:
   ```bash
   uv run alembic current
   ```

5. **Start the development server**:
   ```bash
   uv run uvicorn app.main:app --reload --port 8000
   ```
   Interactive Swagger UI: `http://localhost:8000/docs`

---

## Testing Strategy: Unit vs. Integration

EduMind AI strictly separates fast, offline unit tests from live cloud integration tests:

### 1. Ordinary CI / Offline Unit Tests (Default)
Runs in `< 0.2s` without requiring any cloud database or network access:
```bash
uv run pytest
```
* Runs all tests marked `@pytest.mark.unit` (shallow health check, mocked database health degraded/healthy tests, and in-memory model schema metadata and constraint tests).
* Integration tests requiring live Neon connections are automatically deselected.

### 2. Live Neon Integration Tests
Requires an active cloud database configured in `.env`:
```bash
uv run pytest -m integration
```
* Verifies live database connectivity via `/api/v1/health`.
* Executes a complete create, read, pgvector vector insertion, relationship traversal, and cascade deletion cycle against live Neon tables.

### 3. Run Entire Suite (Unit + Integration)
```bash
uv run pytest -o addopts=""
```

### 4. Code Quality & Formatting (Ruff)
```bash
uv run ruff check
uv run ruff format
```
