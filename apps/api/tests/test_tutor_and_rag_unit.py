import asyncio
import uuid
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient
from google.genai import errors as genai_errors
from sqlalchemy import inspect

from app.main import app
from app.models.document import Document, DocumentChunk, ProcessingJob
from app.models.tutor import TutorConversation, TutorMessage
from app.services.ai_providers import (
    AIProviderConfigurationError,
    AIProviderRateLimitError,
    GeminiEmbeddingProvider,
    GeminiLLMProvider,
    l2_normalize,
)
from app.services.embedding_service import (
    EMBED_COMPLETED,
    EMBED_FAILED,
    EMBED_PENDING,
    JOB_TYPE_EMBED,
    embed_document_chunks,
)
from app.services.retrieval_service import RetrievedChunk
from app.services.tutor_service import (
    build_grounded_user_turn,
    build_rag_system_instruction,
)


@pytest.mark.unit
def test_tutor_models_and_embedding_status_metadata() -> None:
    doc_cols = {col.key for col in inspect(Document).columns}
    assert "embedding_status" in doc_cols

    conv_mapper = inspect(TutorConversation)
    assert conv_mapper.tables[0].name == "tutor_conversations"
    assert {"id", "user_id", "course_id", "title", "tutor_mode"}.issubset(
        {c.key for c in conv_mapper.columns}
    )

    msg_mapper = inspect(TutorMessage)
    assert msg_mapper.tables[0].name == "tutor_messages"
    assert {
        "id",
        "conversation_id",
        "role",
        "content",
        "citations_json",
        "model_name",
        "grounded",
    }.issubset({c.key for c in msg_mapper.columns})


@pytest.mark.unit
def test_gemini_embedding_provider_retry_normalization_and_errors() -> None:
    unconfigured = GeminiEmbeddingProvider(
        api_key=None,
        model="gemini-embedding-001",
        dimensions=768,
    )
    assert unconfigured.is_configured() is False
    with pytest.raises(AIProviderConfigurationError):
        unconfigured.embed_query("hello")

    # Mock transient 429 error followed by success
    sleep_calls: list[float] = []
    raw_vec = [3.0, 4.0] + [0.0] * 766
    fake_embedding_item = MagicMock()
    fake_embedding_item.values = raw_vec
    fake_resp = MagicMock()
    fake_resp.embeddings = [fake_embedding_item]

    rate_limit_exc = genai_errors.APIError(
        429,
        {"error": {"message": "RESOURCE_EXHAUSTED"}},
    )

    mock_client = MagicMock()
    mock_client.models.embed_content.side_effect = [rate_limit_exc, fake_resp]

    with patch("app.services.ai_providers.genai.Client", return_value=mock_client):
        provider = GeminiEmbeddingProvider(
            api_key="fake-secret-key-do-not-leak",
            model="gemini-embedding-001",
            dimensions=768,
            max_retries=2,
            sleep_fn=sleep_calls.append,
        )
        assert provider.is_configured() is True
        vec = provider.embed_query("What is Raft?")

    assert len(vec) == 768
    assert pytest.approx(vec[0], rel=1e-5) == 0.6
    assert pytest.approx(vec[1], rel=1e-5) == 0.8
    assert len(sleep_calls) == 1

    # Exhausted retries raise sanitized AIProviderRateLimitError without leaking API key
    mock_client.models.embed_content.side_effect = rate_limit_exc
    with (
        patch("app.services.ai_providers.genai.Client", return_value=mock_client),
        pytest.raises(AIProviderRateLimitError) as exc_info,
    ):
        provider.embed_documents(["chunk text"])
    assert "fake-secret-key" not in str(exc_info.value)


@pytest.mark.unit
def test_gemini_llm_provider_streaming_and_rate_limit_handling() -> None:
    unconfigured = GeminiLLMProvider(api_key=None, model="gemini-2.5-flash")
    assert unconfigured.is_configured() is False

    async def _run_unconfigured() -> None:
        async for _ in unconfigured.generate_stream(
            system_instruction="sys",
            contents=[{"role": "user", "content": "hi"}],
        ):
            pass

    with pytest.raises(AIProviderConfigurationError):
        asyncio.run(_run_unconfigured())

    # Successful streaming
    chunk1 = MagicMock(text="Raft elects ")
    chunk2 = MagicMock(text="a leader [Source 1].")

    async def _fake_stream():
        yield chunk1
        yield chunk2

    mock_aio_models = MagicMock()

    async def _return_stream(**_kwargs):
        return _fake_stream()

    mock_aio_models.generate_content_stream.side_effect = _return_stream
    mock_client = MagicMock()
    mock_client.aio.models = mock_aio_models

    with patch("app.services.ai_providers.genai.Client", return_value=mock_client):
        llm = GeminiLLMProvider(api_key="test-key", model="gemini-2.5-flash")
        output = asyncio.run(
            llm.generate(
                system_instruction="sys",
                contents=[{"role": "user", "content": "Explain Raft"}],
            )
        )
    assert output == "Raft elects a leader [Source 1]."


@pytest.mark.unit
def test_embed_document_chunks_skips_existing_and_preserves_partial_batches() -> None:
    doc_id = uuid.uuid4()
    job_id = uuid.uuid4()
    doc = Document(
        id=doc_id,
        course_id=uuid.uuid4(),
        filename="notes.pdf",
        storage_key="k",
        mime_type="application/pdf",
        file_size_bytes=100,
        processing_status="COMPLETED",
        embedding_status=EMBED_PENDING,
    )
    job = ProcessingJob(
        id=job_id,
        document_id=doc_id,
        job_type=JOB_TYPE_EMBED,
        status=EMBED_PENDING,
    )
    already_embedded_vec = l2_normalize([1.0] * 768)
    c0 = DocumentChunk(
        id=uuid.uuid4(),
        document_id=doc_id,
        chunk_index=0,
        text_content="Already embedded",
        embedding=already_embedded_vec,
    )
    c1 = DocumentChunk(
        id=uuid.uuid4(),
        document_id=doc_id,
        chunk_index=1,
        text_content="Needs embedding 1",
        embedding=None,
    )
    c2 = DocumentChunk(
        id=uuid.uuid4(),
        document_id=doc_id,
        chunk_index=2,
        text_content="Needs embedding 2",
        embedding=None,
    )

    mock_db = MagicMock()
    mock_db.get.side_effect = lambda model, _id: job if model is ProcessingJob else doc
    mock_db.scalars.return_value.all.return_value = [c0, c1, c2]

    mock_embedder = MagicMock()
    mock_embedder.is_configured.return_value = True
    mock_embedder.embed_documents.return_value = [
        l2_normalize([0.2] * 768),
        l2_normalize([0.3] * 768),
    ]

    embed_document_chunks(
        mock_db,
        document_id=doc_id,
        job_id=job_id,
        embedding_provider=mock_embedder,
        force=False,
    )

    # c0 must NOT be sent again when force=False
    mock_embedder.embed_documents.assert_called_once_with(
        ["Needs embedding 1", "Needs embedding 2"],
        title="notes.pdf",
    )
    assert doc.embedding_status == EMBED_COMPLETED
    assert job.status == EMBED_COMPLETED
    assert c1.embedding is not None
    assert c2.embedding is not None

    # Rate limit failure records EMBED_FAILED cleanly
    c1.embedding = None
    job2 = ProcessingJob(
        id=uuid.uuid4(),
        document_id=doc_id,
        job_type=JOB_TYPE_EMBED,
        status=EMBED_PENDING,
    )
    mock_db.get.side_effect = lambda model, _id: job2 if model is ProcessingJob else doc
    mock_db.scalars.return_value.all.return_value = [c0, c1]
    mock_embedder.embed_documents.side_effect = AIProviderRateLimitError(
        "Rate limit exceeded."
    )

    embed_document_chunks(
        mock_db,
        document_id=doc_id,
        job_id=job2.id,
        embedding_provider=mock_embedder,
        force=False,
    )
    assert doc.embedding_status == EMBED_FAILED
    assert job2.status == EMBED_FAILED
    assert "Rate limit" in (job2.error_details or "")


@pytest.mark.unit
def test_rag_prompt_formatting_and_tutor_auth_guards(client: TestClient) -> None:
    sys_prompt = build_rag_system_instruction("exam")
    assert "Never fabricate citations" in sys_prompt
    assert "[Source N]" in sys_prompt

    chunks = [
        RetrievedChunk(
            chunk_id=uuid.uuid4(),
            document_id=uuid.uuid4(),
            document_name="week3_slides.pptx",
            mime_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
            chunk_index=0,
            page_number=4,
            slide_number=4,
            heading="CAP Theorem",
            text_content="A distributed store cannot guarantee C, A, and P simultaneously.",
            similarity_score=0.91,
            rrf_score=0.032,
        )
    ]
    user_turn = build_grounded_user_turn("What does CAP mean?", chunks)
    assert "[Source 1]" in user_turn
    assert "week3_slides.pptx | Slide 4 | Section: CAP Theorem" in user_turn
    assert "What does CAP mean?" in user_turn

    course_id = str(uuid.uuid4())
    doc_id = str(uuid.uuid4())
    conv_id = str(uuid.uuid4())

    assert client.get(f"/api/v1/tutor/courses/{course_id}/sources").status_code == 401
    assert client.get("/api/v1/tutor/conversations").status_code == 401
    assert (
        client.post(
            "/api/v1/tutor/conversations",
            json={"course_id": course_id},
        ).status_code
        == 401
    )
    assert client.get(f"/api/v1/tutor/conversations/{conv_id}").status_code == 401
    assert client.delete(f"/api/v1/tutor/conversations/{conv_id}").status_code == 401
    assert (
        client.post(
            f"/api/v1/tutor/conversations/{conv_id}/messages",
            json={"message": "Hello"},
        ).status_code
        == 401
    )
    assert client.post(f"/api/v1/documents/{doc_id}/embed").status_code == 401
    assert client.post(f"/api/v1/courses/{course_id}/embed").status_code == 401
    app.dependency_overrides.clear()
