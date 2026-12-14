import io
import json
import uuid
from collections.abc import AsyncIterator

import pytest
from fastapi.testclient import TestClient
from pptx import Presentation
from sqlalchemy import select

from app.db.session import SessionLocal
from app.main import app
from app.models.document import Document, DocumentChunk
from app.models.tutor import TutorConversation, TutorMessage
from app.models.user import User
from app.services.ai_providers import (
    AIProviderRateLimitError,
    get_embedding_provider,
    get_llm_provider,
    l2_normalize,
)
from app.services.file_validation import PDF_MIME, PPTX_MIME
from app.services.storage_service import (
    StorageObjectNotFoundError,
    get_storage_provider,
)


class InMemoryStorageProvider:
    def __init__(self) -> None:
        self.objects: dict[str, tuple[bytes, str]] = {}

    def is_configured(self) -> bool:
        return True

    def upload_bytes(self, key: str, data: bytes, content_type: str) -> None:
        self.objects[key] = (data, content_type)

    def download_bytes(self, key: str) -> bytes:
        if key not in self.objects:
            raise StorageObjectNotFoundError("Missing object")
        return self.objects[key][0]

    def delete_object(self, key: str) -> None:
        self.objects.pop(key, None)


class FakeSemanticEmbeddingProvider:
    """Deterministic semantic embedder separating academic topic vectors cleanly."""

    def __init__(self) -> None:
        self.embed_doc_calls = 0

    @property
    def model_name(self) -> str:
        return "fake-semantic-embed-768"

    @property
    def dimensions(self) -> int:
        return 768

    def is_configured(self) -> bool:
        return True

    def _encode(self, text: str) -> list[float]:
        lowered = text.lower()
        vec = [0.0] * 768
        if any(w in lowered for w in ("raft", "consensus", "leader", "election", "distributed")):
            vec[0] = 1.0
            vec[1] = 0.2
        elif any(w in lowered for w in ("eigenvalue", "matrix", "spectral", "orthogonal")):
            vec[10] = 1.0
            vec[11] = 0.2
        elif any(w in lowered for w in ("cap", "partition", "availability", "consistency")):
            vec[20] = 1.0
            vec[21] = 0.2
        else:
            # Orthogonal region for unrelated queries (cosine distance == 1.0 > 0.65)
            vec[500] = 1.0
        return l2_normalize(vec)

    def embed_documents(
        self, texts: list[str], *, title: str | None = None
    ) -> list[list[float]]:
        self.embed_doc_calls += len(texts)
        return [self._encode(t) for t in texts]

    def embed_query(self, text: str) -> list[float]:
        return self._encode(text)


class FakeLLMProvider:
    def __init__(self) -> None:
        self.calls: list[dict] = []
        self.should_rate_limit = False

    @property
    def model_name(self) -> str:
        return "fake-gemini-2.5-flash"

    def is_configured(self) -> bool:
        return True

    async def generate(
        self, *, system_instruction: str, contents: list[dict[str, str]]
    ) -> str:
        parts: list[str] = []
        async for chunk in self.generate_stream(
            system_instruction=system_instruction, contents=contents
        ):
            parts.append(chunk)
        return "".join(parts)

    async def generate_stream(
        self, *, system_instruction: str, contents: list[dict[str, str]]
    ) -> AsyncIterator[str]:
        self.calls.append(
            {"system_instruction": system_instruction, "contents": contents}
        )
        if self.should_rate_limit:
            raise AIProviderRateLimitError(
                "Cloud AI generation rate limit exceeded. Please wait briefly."
            )
        yield "Based on your course slides [Source 1], "
        yield "Raft handles leader election and log replication."


def _build_pdf(pages: list[str]) -> bytes:
    objects: list[bytes] = []
    page_ids = [4 + i * 2 for i in range(len(pages))]
    kids = " ".join(f"{pid} 0 R" for pid in page_ids)
    objects.append(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")
    objects.append(
        f"2 0 obj\n<< /Type /Pages /Kids [{kids}] /Count {len(pages)} >>\nendobj\n".encode(
            "ascii"
        )
    )
    objects.append(
        b"3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n"
    )
    for idx, text in enumerate(pages):
        p_id = 4 + idx * 2
        c_id = p_id + 1
        escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        stream = f"BT\n/F1 12 Tf\n72 720 Td\n({escaped}) Tj\nET\n".encode("latin-1")
        objects.append(
            (
                f"{p_id} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
                f"/Resources << /Font << /F1 3 0 R >> >> /Contents {c_id} 0 R >>\nendobj\n"
            ).encode("ascii")
        )
        objects.append(
            f"{c_id} 0 obj\n<< /Length {len(stream)} >>\nstream\n".encode("ascii")
            + stream
            + b"endstream\nendobj\n"
        )
    buf = io.BytesIO()
    buf.write(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objects:
        offsets.append(buf.tell())
        buf.write(obj)
    xref = buf.tell()
    buf.write(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode("ascii"))
    for off in offsets[1:]:
        buf.write(f"{off:010d} 00000 n \n".encode("ascii"))
    buf.write(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode(
            "ascii"
        )
    )
    return buf.getvalue()


def _build_pptx(slides: list[tuple[str, str]]) -> bytes:
    prs = Presentation()
    for title, body in slides:
        slide = prs.slides.add_slide(prs.slide_layouts[1])
        slide.shapes.title.text = title
        slide.placeholders[1].text = body
    buf = io.BytesIO()
    prs.save(buf)
    return buf.getvalue()


def _parse_sse(raw_body: str) -> list[tuple[str, dict]]:
    events: list[tuple[str, dict]] = []
    for block in raw_body.strip().split("\n\n"):
        if not block.strip():
            continue
        event_name = "message"
        data_json = "{}"
        for line in block.splitlines():
            if line.startswith("event:"):
                event_name = line.partition(":")[2].strip()
            elif line.startswith("data:"):
                data_json = line.partition(":")[2].strip()
        events.append((event_name, json.loads(data_json)))
    return events


@pytest.mark.integration
def test_end_to_end_rag_embedding_retrieval_tutor_citations_and_isolation() -> None:
    """
    Live Neon PostgreSQL + pgvector RAG & AI Tutor integration test:
    - Auto-embedding upon document upload & duplicate-embedding prevention
    - Semantic + full-text hybrid retrieval accuracy with page & slide citations
    - Insufficient-context guardrail on unrelated questions (grounded=False)
    - Cross-user isolation across courses and tutor conversations
    - Persisted multi-turn conversation history & rate-limit error recovery
    """
    storage = InMemoryStorageProvider()
    embedder = FakeSemanticEmbeddingProvider()
    llm = FakeLLMProvider()

    app.dependency_overrides[get_storage_provider] = lambda: storage
    app.dependency_overrides[get_embedding_provider] = lambda: embedder
    app.dependency_overrides[get_llm_provider] = lambda: llm

    suffix = uuid.uuid4().hex[:8]
    email_a = f"rag_owner_{suffix}@university.edu"
    email_b = f"rag_other_{suffix}@university.edu"
    password = "StrongRagPassword!2026"

    client_a = TestClient(app)
    client_b = TestClient(app)

    try:
        reg_a = client_a.post(
            "/api/v1/auth/register",
            json={"email": email_a, "full_name": "Rag Owner", "password": password},
        )
        assert reg_a.status_code == 201
        csrf_a = reg_a.json()["csrf_token"]

        reg_b = client_b.post(
            "/api/v1/auth/register",
            json={"email": email_b, "full_name": "Rag Outsider", "password": password},
        )
        assert reg_b.status_code == 201
        csrf_b = reg_b.json()["csrf_token"]

        # Create Course A (Distributed Systems)
        course_res = client_a.post(
            "/api/v1/courses",
            headers={"X-CSRF-Token": csrf_a},
            json={"title": "Distributed Systems", "code": "CS 401"},
        )
        assert course_res.status_code == 201
        course_id = course_res.json()["id"]

        # Upload 1 PDF and 1 PPTX -> extraction + 768-d embedding run automatically
        pdf_bytes = _build_pdf(
            [
                "Page one introduces Raft consensus and leader election.",
                "Page two explains eigenvalue matrix spectral decomposition.",
            ]
        )
        pdf_res = client_a.post(
            f"/api/v1/courses/{course_id}/documents",
            headers={"X-CSRF-Token": csrf_a},
            files={"file": ("consensus_lecture.pdf", pdf_bytes, PDF_MIME)},
        )
        assert pdf_res.status_code == 201
        pdf_id = pdf_res.json()["id"]

        pptx_bytes = _build_pptx(
            [
                ("CAP Theorem", "Consistency, Availability, and Partition Tolerance."),
            ]
        )
        pptx_res = client_a.post(
            f"/api/v1/courses/{course_id}/documents",
            headers={"X-CSRF-Token": csrf_a},
            files={"file": ("cap_slides.pptx", pptx_bytes, PPTX_MIME)},
        )
        assert pptx_res.status_code == 201

        # Verify DB status & embeddings stored
        sources_res = client_a.get(f"/api/v1/tutor/courses/{course_id}/sources")
        assert sources_res.status_code == 200
        sources_data = sources_res.json()
        assert sources_data["extracted_documents"] == 2
        assert sources_data["embedded_documents"] == 2
        assert sources_data["total_chunks"] == 3
        assert sources_data["embedded_chunks"] == 3
        assert sources_data["ai_configured"] is True

        # Triggering course embed again when nothing is missing queues 0 docs (duplicate guard)
        calls_before = embedder.embed_doc_calls
        re_embed = client_a.post(
            f"/api/v1/courses/{course_id}/embed",
            headers={"X-CSRF-Token": csrf_a},
        )
        assert re_embed.status_code == 202
        assert re_embed.json()["queued_documents"] == 0
        assert embedder.embed_doc_calls == calls_before

        # Create Tutor Conversation
        conv_res = client_a.post(
            "/api/v1/tutor/conversations",
            headers={"X-CSRF-Token": csrf_a},
            json={"course_id": course_id, "tutor_mode": "detailed"},
        )
        assert conv_res.status_code == 201
        conv_id = conv_res.json()["id"]

        # Turn 1: Question about Raft leader election -> retrieves Page 1 of PDF with citation
        msg1_res = client_a.post(
            f"/api/v1/tutor/conversations/{conv_id}/messages",
            headers={"X-CSRF-Token": csrf_a},
            json={"message": "How does Raft leader election work?", "top_k": 2},
        )
        assert msg1_res.status_code == 200
        events1 = _parse_sse(msg1_res.text)
        citations_ev = next(p for e, p in events1 if e == "citations")
        assert citations_ev["grounded"] is True
        assert citations_ev["citations"][0]["document_name"] == "consensus_lecture.pdf"
        assert citations_ev["citations"][0]["page_number"] == 1
        done_ev1 = next(p for e, p in events1 if e == "done")
        assert done_ev1["assistant_message"]["grounded"] is True
        assert "Raft handles leader election" in done_ev1["assistant_message"]["content"]

        # Turn 2: Slide-specific query -> verifies slide_number & heading citation
        msg2_res = client_a.post(
            f"/api/v1/tutor/conversations/{conv_id}/messages",
            headers={"X-CSRF-Token": csrf_a},
            json={"message": "What does CAP theorem say about partition tolerance?"},
        )
        assert msg2_res.status_code == 200
        events2 = _parse_sse(msg2_res.text)
        cit2 = next(p for e, p in events2 if e == "citations")
        assert cit2["citations"][0]["document_name"] == "cap_slides.pptx"
        assert cit2["citations"][0]["slide_number"] == 1
        assert cit2["citations"][0]["heading"] == "CAP Theorem"
        # Verify prior conversation history was passed to LLM for follow-up context
        assert len(llm.calls[-1]["contents"]) >= 3

        # Turn 3: Unsupported off-topic question -> grounded=False, no fabricated citations
        msg3_res = client_a.post(
            f"/api/v1/tutor/conversations/{conv_id}/messages",
            headers={"X-CSRF-Token": csrf_a},
            json={"message": "What is the recipe for chocolate chip cookies?"},
        )
        assert msg3_res.status_code == 200
        events3 = _parse_sse(msg3_res.text)
        cit3 = next(p for e, p in events3 if e == "citations")
        assert cit3["grounded"] is False
        assert cit3["citations"] == []
        done_ev3 = next(p for e, p in events3 if e == "done")
        assert done_ev3["assistant_message"]["grounded"] is False
        assert "do not contain enough relevant information" in done_ev3["assistant_message"]["content"]

        # Verify persisted conversation history & auto-derived title
        hist_res = client_a.get(f"/api/v1/tutor/conversations/{conv_id}")
        assert hist_res.status_code == 200
        hist = hist_res.json()
        assert hist["title"] == "How does Raft leader election work?"
        assert len(hist["messages"]) == 6

        # Turn 4: Upstream LLM rate-limit failure emits SSE error and does NOT save broken turn
        llm.should_rate_limit = True
        msg4_res = client_a.post(
            f"/api/v1/tutor/conversations/{conv_id}/messages",
            headers={"X-CSRF-Token": csrf_a},
            json={"message": "Explain consensus again."},
        )
        assert msg4_res.status_code == 200
        events4 = _parse_sse(msg4_res.text)
        err_ev = next(p for e, p in events4 if e == "error")
        assert err_ev["status"] == 429
        llm.should_rate_limit = False

        # Message count remains 6 after failed generation
        assert len(client_a.get(f"/api/v1/tutor/conversations/{conv_id}").json()["messages"]) == 6

        # Cross-user isolation: Student B cannot access Student A's course sources, embeds, or conversations
        assert (
            client_b.get(f"/api/v1/tutor/courses/{course_id}/sources").status_code
            == 403
        )
        assert (
            client_b.post(
                "/api/v1/tutor/conversations",
                headers={"X-CSRF-Token": csrf_b},
                json={"course_id": course_id},
            ).status_code
            == 403
        )
        assert client_b.get(f"/api/v1/tutor/conversations/{conv_id}").status_code == 403
        assert (
            client_b.post(
                f"/api/v1/tutor/conversations/{conv_id}/messages",
                headers={"X-CSRF-Token": csrf_b},
                json={"message": "Steal private context"},
            ).status_code
            == 403
        )
        assert (
            client_b.post(
                f"/api/v1/documents/{pdf_id}/embed",
                headers={"X-CSRF-Token": csrf_b},
            ).status_code
            == 403
        )

        # Delete conversation
        assert (
            client_a.delete(
                f"/api/v1/tutor/conversations/{conv_id}",
                headers={"X-CSRF-Token": csrf_a},
            ).status_code
            == 204
        )
        with SessionLocal() as db:
            assert db.get(TutorConversation, uuid.UUID(conv_id)) is None
            assert (
                db.scalar(
                    select(TutorMessage).where(
                        TutorMessage.conversation_id == uuid.UUID(conv_id)
                    )
                )
                is None
            )
            chunks = db.scalars(
                select(DocumentChunk).where(
                    DocumentChunk.document_id == uuid.UUID(pdf_id)
                )
            ).all()
            assert len(chunks) == 2
            assert chunks[0].embedding is not None
            assert len(chunks[0].embedding) == 768
            doc = db.get(Document, uuid.UUID(pdf_id))
            assert doc is not None and doc.embedding_status == "COMPLETED"
    finally:
        app.dependency_overrides.clear()
        with SessionLocal() as cleanup_db:
            for email in (email_a, email_b):
                user = cleanup_db.scalar(select(User).where(User.email == email))
                if user is not None:
                    cleanup_db.delete(user)
            cleanup_db.commit()


@pytest.mark.integration
def test_live_gemini_embeddings_rag_and_grounded_tutor() -> None:
    """
    Full live cloud integration test across:
    - Real Neon PostgreSQL + pgvector
    - Real Cloudflare R2 object storage
    - Real Google Gemini API (gemini-embedding-001 768d + gemini-2.5-flash SSE)
    """
    storage = get_storage_provider()
    embedder = get_embedding_provider()
    llm = get_llm_provider()
    if not (storage.is_configured() and embedder.is_configured() and llm.is_configured()):
        pytest.skip("Live R2 and GEMINI_API_KEY credentials are required for this test.")

    suffix = uuid.uuid4().hex[:8]
    email = f"live_gemini_{suffix}@university.edu"
    password = "LiveGeminiPassword!2026"
    client = TestClient(app)
    uploaded_doc_id: str | None = None

    try:
        reg = client.post(
            "/api/v1/auth/register",
            json={"email": email, "full_name": "Live Gemini Student", "password": password},
        )
        assert reg.status_code == 201
        csrf = reg.json()["csrf_token"]

        course_res = client.post(
            "/api/v1/courses",
            headers={"X-CSRF-Token": csrf},
            json={"title": "Computer Architecture", "code": "CS 320"},
        )
        assert course_res.status_code == 201
        course_id = course_res.json()["id"]

        pdf_bytes = _build_pdf(
            [
                "Page 1: A set-associative cache reduces conflict misses by allowing each memory block to map to N ways within a cache set using LRU replacement.",
                "Page 2: Branch prediction uses a 2-bit saturating counter to predict conditional jump outcomes in pipelined processors.",
            ]
        )
        upload_res = client.post(
            f"/api/v1/courses/{course_id}/documents",
            headers={"X-CSRF-Token": csrf},
            files={"file": ("cache_architecture.pdf", pdf_bytes, PDF_MIME)},
        )
        assert upload_res.status_code == 201
        uploaded_doc_id = upload_res.json()["id"]

        detail = client.get(f"/api/v1/documents/{uploaded_doc_id}").json()
        assert detail["processing_status"] == "COMPLETED"
        assert detail["embedding_status"] == "COMPLETED"
        assert detail["chunk_count"] == 2
        assert detail["embedded_chunk_count"] == 2

        conv = client.post(
            "/api/v1/tutor/conversations",
            headers={"X-CSRF-Token": csrf},
            json={"course_id": course_id, "tutor_mode": "detailed"},
        ).json()

        chat_res = client.post(
            f"/api/v1/tutor/conversations/{conv['id']}/messages",
            headers={"X-CSRF-Token": csrf},
            json={
                "message": "How does a set-associative cache reduce conflict misses?",
                "top_k": 2,
            },
        )
        assert chat_res.status_code == 200
        events = _parse_sse(chat_res.text)
        cit_ev = next(p for e, p in events if e == "citations")
        assert cit_ev["grounded"] is True
        assert cit_ev["citations"][0]["document_name"] == "cache_architecture.pdf"
        assert cit_ev["citations"][0]["page_number"] == 1

        done_ev = next(p for e, p in events if e == "done")
        answer_text = done_ev["assistant_message"]["content"]
        assert len(answer_text) > 20
        assert (
            "conflict" in answer_text.lower()
            or "lru" in answer_text.lower()
            or "way" in answer_text.lower()
            or "source 1" in answer_text.lower()
        )
    finally:
        if uploaded_doc_id:
            with SessionLocal() as db:
                doc = db.get(Document, uuid.UUID(uploaded_doc_id))
                if doc is not None:
                    try:
                        storage.delete_object(doc.storage_key)
                    except StorageObjectNotFoundError:
                        pass
        with SessionLocal() as cleanup_db:
            user = cleanup_db.scalar(select(User).where(User.email == email))
            if user is not None:
                cleanup_db.delete(user)
            cleanup_db.commit()
