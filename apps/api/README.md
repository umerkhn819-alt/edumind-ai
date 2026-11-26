# EduMind AI — Backend API (`apps/api`)

FastAPI backend service powering EduMind AI's course management, document RAG, and academic tutoring.

## Architecture & Technology Stack

- **Framework**: FastAPI (Python 3.12)
- **Dependency Management**: [uv](https://docs.astral.sh/uv/)
- **Configuration**: Pydantic Settings (`pydantic-settings`)
- **ORM & Database**: SQLAlchemy 2 (Declarative Mappings) with `psycopg` (v3)
- **Vector Search**: `pgvector` extension (768-dim embeddings for Gemini & Sentence Transformers)
- **Migrations**: Alembic
- **Testing**: pytest (separated unit & integration suites) & HTTPX
- **Target Database**: Cloud-hosted PostgreSQL with `pgvector` extension (Neon Serverless — Non-Supabase)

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
