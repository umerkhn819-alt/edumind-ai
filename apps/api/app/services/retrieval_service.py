import uuid
from dataclasses import dataclass
from typing import Any

from sqlalchemy import and_, exists, func, literal, or_, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.course import Course, Enrollment
from app.models.document import Document, DocumentChunk
from app.services.ai_providers import EmbeddingProvider


@dataclass(frozen=True)
class RetrievedChunk:
    """Authorized document chunk matched via vector or hybrid retrieval."""

    chunk_id: uuid.UUID
    document_id: uuid.UUID
    document_name: str
    mime_type: str
    chunk_index: int
    page_number: int | None
    slide_number: int | None
    heading: str | None
    text_content: str
    similarity_score: float
    rrf_score: float


def _authorized_course_filter(user_id: uuid.UUID):
    is_enrolled_subquery = exists(
        select(Enrollment.id).where(
            Enrollment.course_id == Course.id,
            Enrollment.user_id == user_id,
        )
    )
    return or_(Course.owner_id == user_id, is_enrolled_subquery)


def _extract_chunk_metadata(
    meta: dict[str, Any] | None,
) -> tuple[int | None, str | None]:
    if not meta:
        return None, None
    slide_raw = meta.get("slide_number")
    slide_number = int(slide_raw) if isinstance(slide_raw, int) else None
    heading_raw = meta.get("heading")
    heading = str(heading_raw) if isinstance(heading_raw, str) and heading_raw else None
    return slide_number, heading


def retrieve_relevant_chunks(
    db: Session,
    *,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
    query_text: str,
    embedding_provider: EmbeddingProvider,
    document_ids: list[uuid.UUID] | None = None,
    top_k: int | None = None,
    max_cosine_distance: float | None = None,
) -> list[RetrievedChunk]:
    """
    Retrieve relevant document chunks strictly scoped to an authorized student's course
    (and optional document subset) using hybrid pgvector cosine search + PostgreSQL
    full-text search merged with Reciprocal Rank Fusion (RRF).
    """
    cleaned_query = query_text.strip()
    if not cleaned_query:
        return []

    k = max(1, min(15, top_k or settings.RAG_TOP_K))
    distance_cutoff = (
        max_cosine_distance
        if max_cosine_distance is not None
        else settings.RAG_MAX_COSINE_DISTANCE
    )
    candidate_pool = max(20, k * 4)

    base_conditions = [
        Course.id == course_id,
        _authorized_course_filter(user_id),
        Document.course_id == Course.id,
        Document.processing_status == "COMPLETED",
        DocumentChunk.document_id == Document.id,
    ]
    if document_ids:
        base_conditions.append(Document.id.in_(document_ids))

    embedded_exists = (
        db.scalar(
            select(DocumentChunk.id)
            .join(Document, DocumentChunk.document_id == Document.id)
            .join(Course, Document.course_id == Course.id)
            .where(*base_conditions, DocumentChunk.embedding.is_not(None))
            .limit(1)
        )
        is not None
    )

    if embedded_exists and embedding_provider.is_configured():
        query_vector = embedding_provider.embed_query(cleaned_query)
        distance_expr = DocumentChunk.embedding.cosine_distance(query_vector)

        semantic_cte = (
            select(
                DocumentChunk.id.label("chunk_id"),
                distance_expr.label("distance"),
                func.row_number().over(order_by=distance_expr.asc()).label("sem_rank"),
            )
            .select_from(DocumentChunk)
            .join(Document, DocumentChunk.document_id == Document.id)
            .join(Course, Document.course_id == Course.id)
            .where(*base_conditions, DocumentChunk.embedding.is_not(None))
            .order_by(distance_expr.asc())
            .limit(candidate_pool)
            .cte("semantic_candidates")
        )

        fts_doc = func.to_tsvector("english", DocumentChunk.text_content)
        fts_query = func.plainto_tsquery("english", cleaned_query)
        fts_rank_expr = func.ts_rank_cd(fts_doc, fts_query)

        keyword_cte = (
            select(
                DocumentChunk.id.label("chunk_id"),
                func.row_number()
                .over(order_by=fts_rank_expr.desc())
                .label("kw_rank"),
            )
            .select_from(DocumentChunk)
            .join(Document, DocumentChunk.document_id == Document.id)
            .join(Course, Document.course_id == Course.id)
            .where(*base_conditions, fts_doc.op("@@")(fts_query))
            .order_by(fts_rank_expr.desc())
            .limit(candidate_pool)
            .cte("keyword_candidates")
        )

        rrf_k = 60.0
        sem_id = semantic_cte.c.chunk_id
        kw_id = keyword_cte.c.chunk_id
        rrf_expr = (
            func.coalesce(1.0 / (rrf_k + semantic_cte.c.sem_rank), 0.0)
            + func.coalesce(1.0 / (rrf_k + keyword_cte.c.kw_rank), 0.0)
        ).label("rrf_score")

        combined_subq = (
            select(
                func.coalesce(sem_id, kw_id).label("chunk_id"),
                semantic_cte.c.distance.label("distance"),
                keyword_cte.c.kw_rank.label("kw_rank"),
                rrf_expr,
            )
            .select_from(
                semantic_cte.outerjoin(
                    keyword_cte,
                    sem_id == kw_id,
                    full=True,
                )
            )
            .where(
                or_(
                    and_(
                        semantic_cte.c.distance.is_not(None),
                        semantic_cte.c.distance <= distance_cutoff,
                    ),
                    keyword_cte.c.kw_rank.is_not(None),
                )
            )
            .subquery("hybrid_ranked")
        )

        rows = db.execute(
            select(
                DocumentChunk,
                Document.filename,
                Document.mime_type,
                combined_subq.c.distance,
                combined_subq.c.rrf_score,
            )
            .join(combined_subq, DocumentChunk.id == combined_subq.c.chunk_id)
            .join(Document, DocumentChunk.document_id == Document.id)
            .order_by(combined_subq.c.rrf_score.desc())
            .limit(k)
        ).all()

        results: list[RetrievedChunk] = []
        for chunk, filename, mime_type, distance, rrf_score in rows:
            similarity = (
                max(0.0, min(1.0, 1.0 - float(distance)))
                if distance is not None
                else 0.5
            )
            slide_number, heading = _extract_chunk_metadata(chunk.metadata_json)
            results.append(
                RetrievedChunk(
                    chunk_id=chunk.id,
                    document_id=chunk.document_id,
                    document_name=filename,
                    mime_type=mime_type,
                    chunk_index=chunk.chunk_index,
                    page_number=chunk.page_number,
                    slide_number=slide_number,
                    heading=heading,
                    text_content=chunk.text_content,
                    similarity_score=round(similarity, 4),
                    rrf_score=round(float(rrf_score), 6),
                )
            )
        return results

    # Fallback when chunks have not been embedded yet: keyword FTS only
    fts_doc = func.to_tsvector("english", DocumentChunk.text_content)
    fts_query = func.plainto_tsquery("english", cleaned_query)
    fts_rank_expr = func.ts_rank_cd(fts_doc, fts_query)

    rows = db.execute(
        select(
            DocumentChunk,
            Document.filename,
            Document.mime_type,
            literal(None).label("distance"),
            fts_rank_expr.label("fts_score"),
        )
        .join(Document, DocumentChunk.document_id == Document.id)
        .join(Course, Document.course_id == Course.id)
        .where(*base_conditions, fts_doc.op("@@")(fts_query))
        .order_by(fts_rank_expr.desc())
        .limit(k)
    ).all()

    results = []
    for chunk, filename, mime_type, _, fts_score in rows:
        slide_number, heading = _extract_chunk_metadata(chunk.metadata_json)
        score_val = round(min(1.0, float(fts_score or 0.0)), 4)
        results.append(
            RetrievedChunk(
                chunk_id=chunk.id,
                document_id=chunk.document_id,
                document_name=filename,
                mime_type=mime_type,
                chunk_index=chunk.chunk_index,
                page_number=chunk.page_number,
                slide_number=slide_number,
                heading=heading,
                text_content=chunk.text_content,
                similarity_score=score_val,
                rrf_score=score_val,
            )
        )
    return results
