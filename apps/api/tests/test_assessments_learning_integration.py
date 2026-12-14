import io
import uuid
from collections.abc import AsyncIterator
from datetime import date, timedelta
from typing import TypeVar

import pytest
from fastapi.testclient import TestClient
from pydantic import BaseModel
from sqlalchemy import select

from app.db.session import SessionLocal
from app.main import app
from app.models.document import Document
from app.models.user import User
from app.services.ai_providers import (
    get_embedding_provider,
    get_llm_provider,
    l2_normalize,
)
from app.services.assessment_service import (
    _GeneratedAssessmentPayload,
    _GradedShortAnswerPayload,
)
from app.services.file_validation import PDF_MIME
from app.services.flashcard_service import (
    _GeneratedFlashcardItem,
    _GeneratedFlashcardsEnvelope,
)
from app.services.storage_service import (
    StorageObjectNotFoundError,
    get_storage_provider,
)

T = TypeVar("T", bound=BaseModel)


class _MemStorage:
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


class _DeterministicEmbedder:
    @property
    def model_name(self) -> str:
        return "fake-embed-768"

    @property
    def dimensions(self) -> int:
        return 768

    def is_configured(self) -> bool:
        return True

    def _encode(self, text: str) -> list[float]:
        vec = [0.0] * 768
        vec[0] = 1.0 if "raft" in text.lower() or "consensus" in text.lower() else 0.3
        vec[1] = 0.5
        return l2_normalize(vec)

    def embed_documents(
        self, texts: list[str], *, title: str | None = None
    ) -> list[list[float]]:
        return [self._encode(t) for t in texts]

    def embed_query(self, text: str) -> list[float]:
        return self._encode(text)


class _StructuredFakeLLM:
    @property
    def model_name(self) -> str:
        return "fake-gemini-2.5-flash"

    def is_configured(self) -> bool:
        return True

    def generate(self, *, system_instruction: str, contents: list[dict]) -> str:
        return "Grounded explanation from course materials."

    async def stream_generate(
        self, *, system_instruction: str, contents: list[dict]
    ) -> AsyncIterator[str]:
        yield "Grounded explanation."

    def generate_structured(
        self,
        *,
        system_instruction: str,
        prompt: str,
        response_schema: type[T],
    ) -> T:
        if response_schema is _GeneratedAssessmentPayload:
            return response_schema.model_validate(
                {
                    "suggested_title": "Raft Consensus Assessment",
                    "questions": [
                        {
                            "question_type": "mcq",
                            "topic": "Raft Leader Election",
                            "difficulty": "medium",
                            "prompt": "What mechanism prevents split votes from stalling Raft elections indefinitely?",
                            "options": [
                                "Randomized election timeouts",
                                "Round-robin token passing",
                                "Static priority lists",
                                "Two-phase locking",
                            ],
                            "correct_answer": "Randomized election timeouts",
                            "grading_rubric": "Exact MCQ option match.",
                            "explanation": "Raft assigns randomized election timeouts so one candidate usually wins quickly.",
                            "source_numbers": [1],
                        },
                        {
                            "question_type": "true_false",
                            "topic": "Raft Safety",
                            "difficulty": "easy",
                            "prompt": "True or False: Only a Raft candidate with an up-to-date log can win a majority vote.",
                            "options": ["True", "False"],
                            "correct_answer": "True",
                            "grading_rubric": "Exact True/False match.",
                            "explanation": "Voters reject RequestVote RPCs from candidates with less complete logs.",
                            "source_numbers": [1],
                        },
                        {
                            "question_type": "short_answer",
                            "topic": "Log Replication",
                            "difficulty": "hard",
                            "prompt": "When does a Raft leader consider a log entry committed?",
                            "options": None,
                            "correct_answer": "Once the entry has been safely replicated to a majority of servers in the cluster.",
                            "grading_rubric": "Must mention replication to a majority/quorum of nodes.",
                            "explanation": "A majority quorum guarantees future leaders contain committed entries.",
                            "source_numbers": [1],
                        },
                    ]
                }
            )
        if response_schema is _GradedShortAnswerPayload:
            return response_schema.model_validate(
                {
                    "score_awarded": 1.0,
                    "is_correct": True,
                    "confidence": 0.95,
                    "feedback": "Correctly explains majority quorum replication.",
                }
            )
        if response_schema is _GeneratedFlashcardsEnvelope:
            return response_schema.model_validate(
                {
                    "flashcards": [
                        _GeneratedFlashcardItem(
                            topic="Raft Consensus",
                            front_question="Why does Raft use randomized election timeouts?",
                            back_answer="To break split votes quickly so a single candidate collects a majority.",
                            source_reference="raft_notes.pdf (Page 1)",
                        ).model_dump(),
                        _GeneratedFlashcardItem(
                            topic="Log Replication",
                            front_question="When is a Raft log entry considered committed?",
                            back_answer="When replicated to a majority of servers in the current term.",
                            source_reference="raft_notes.pdf (Page 1)",
                        ).model_dump(),
                    ]
                }
            )
        raise AssertionError(f"Unexpected schema {response_schema}")


def _build_pdf(pages: list[str]) -> bytes:
    buf = io.BytesIO()
    buf.write(b"%PDF-1.4\n")
    objects: list[bytes] = []
    kids_refs = " ".join(f"{3 + i * 2} 0 R" for i in range(len(pages)))
    objects.append(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")
    objects.append(
        f"2 0 obj\n<< /Type /Pages /Kids [{kids_refs}] /Count {len(pages)} >>\nendobj\n".encode(
            "ascii"
        )
    )
    font_obj_num = 3 + len(pages) * 2
    for i, text in enumerate(pages):
        page_num = 3 + i * 2
        content_num = page_num + 1
        escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        stream = f"BT /F1 12 Tf 72 720 Td ({escaped}) Tj ET".encode("latin-1")
        objects.append(
            (
                f"{page_num} 0 obj\n"
                f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
                f"/Resources << /Font << /F1 {font_obj_num} 0 R >> >> "
                f"/Contents {content_num} 0 R >>\nendobj\n"
            ).encode("ascii")
        )
        objects.append(
            (
                f"{content_num} 0 obj\n<< /Length {len(stream)} >>\n"
                f"stream\n"
            ).encode("ascii")
            + stream
            + b"\nendstream\nendobj\n"
        )
    objects.append(
        f"{font_obj_num} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n".encode(
            "ascii"
        )
    )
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


@pytest.mark.integration
def test_end_to_end_assessments_planner_flashcards_analytics_and_isolation() -> None:
    """
    Live Neon PostgreSQL integration flow covering:
    - User profile preferences PATCH /api/v1/auth/me
    - Course-grounded assessment generation without pre-submission answer leakage
    - Attempt start, draft auto-save/resume, evaluation, duplicate submit 409, and review
    - Study planner & task completion + adaptive recommendations
    - Manual + AI-generated flashcards + FSRS review scheduling
    - Live analytics overview & dashboard aggregation + cross-user 403 isolation
    """
    storage = _MemStorage()
    embedder = _DeterministicEmbedder()
    llm = _StructuredFakeLLM()

    app.dependency_overrides[get_storage_provider] = lambda: storage
    app.dependency_overrides[get_embedding_provider] = lambda: embedder
    app.dependency_overrides[get_llm_provider] = lambda: llm

    suffix = uuid.uuid4().hex[:8]
    email_a = f"phase12_student_{suffix}@university.edu"
    email_b = f"phase12_outsider_{suffix}@university.edu"
    password = "StrongTestPassword!2026"

    client_a = TestClient(app)
    client_b = TestClient(app)
    uploaded_doc_id: str | None = None

    try:
        # 1. Register two isolated students
        reg_a = client_a.post(
            "/api/v1/auth/register",
            json={"email": email_a, "full_name": "Ada Lovelace", "password": password},
        )
        assert reg_a.status_code == 201
        csrf_a = reg_a.json()["csrf_token"]

        reg_b = client_b.post(
            "/api/v1/auth/register",
            json={"email": email_b, "full_name": "Outsider User", "password": password},
        )
        assert reg_b.status_code == 201
        csrf_b = reg_b.json()["csrf_token"]

        # Update Student A preferences
        pref_res = client_a.patch(
            "/api/v1/auth/me",
            headers={"X-CSRF-Token": csrf_a},
            json={
                "major": "Distributed Computing",
                "academic_term": "Fall 2026",
                "preferred_tutor_mode": "exam",
                "daily_study_target_hours": 3.5,
            },
        )
        assert pref_res.status_code == 200
        assert pref_res.json()["major"] == "Distributed Computing"
        assert pref_res.json()["preferred_tutor_mode"] == "exam"
        assert pref_res.json()["daily_study_target_hours"] == 3.5

        # 2. Create course & upload document
        course_res = client_a.post(
            "/api/v1/courses",
            headers={"X-CSRF-Token": csrf_a},
            json={"title": "Distributed Consensus", "code": "CS 520"},
        )
        assert course_res.status_code == 201
        course_id = course_res.json()["id"]

        pdf_bytes = _build_pdf(
            [
                "Raft achieves consensus using randomized election timeouts and commits log entries once replicated to a majority quorum."
            ]
        )
        doc_res = client_a.post(
            f"/api/v1/courses/{course_id}/documents",
            headers={"X-CSRF-Token": csrf_a},
            files={"file": ("raft_notes.pdf", pdf_bytes, PDF_MIME)},
        )
        assert doc_res.status_code == 201
        uploaded_doc_id = doc_res.json()["id"]

        # 3. Generate assessment (must NOT expose correct_answer before submission)
        gen_res = client_a.post(
            "/api/v1/assessments/generate",
            headers={"X-CSRF-Token": csrf_a},
            json={
                "course_id": course_id,
                "topic": "Raft consensus",
                "difficulty": "medium",
                "question_count": 3,
                "question_types": ["mcq", "true_false", "short_answer"],
                "time_limit_minutes": 15,
                "assessment_mode": "timed_exam",
            },
        )
        assert gen_res.status_code == 201
        assmt = gen_res.json()
        assessment_id = assmt["id"]
        assert len(assmt["questions"]) == 3
        for q in assmt["questions"]:
            assert "correct_answer" not in q
            assert "explanation" not in q

        # 4. Start attempt, save draft, verify recovery across reload
        att_res = client_a.post(
            f"/api/v1/assessments/{assessment_id}/attempts",
            headers={"X-CSRF-Token": csrf_a},
        )
        assert att_res.status_code == 201
        attempt = att_res.json()
        attempt_id = attempt["id"]
        q0, q1, q2 = attempt["questions"]

        draft_answers = {
            q0["id"]: "Randomized election timeouts",
            q1["id"]: "False",  # deliberately wrong to test weak topic detection!
        }
        draft_res = client_a.patch(
            f"/api/v1/assessments/attempts/{attempt_id}/draft",
            headers={"X-CSRF-Token": csrf_a},
            json={"answers": draft_answers, "flagged_question_ids": [q2["id"]]},
        )
        assert draft_res.status_code == 200

        reloaded = client_a.get(f"/api/v1/assessments/attempts/{attempt_id}")
        assert reloaded.status_code == 200
        assert reloaded.json()["draft_answers"] == draft_answers
        assert reloaded.json()["flagged_question_ids"] == [q2["id"]]
        assert "correct_answer" not in reloaded.json()["questions"][0]

        # Student B isolation check
        assert (
            client_b.get(f"/api/v1/assessments/{assessment_id}").status_code == 403
        )
        assert (
            client_b.get(f"/api/v1/assessments/attempts/{attempt_id}").status_code == 403
        )

        # 5. Submit attempt -> graded with topic breakdown & citations
        final_answers = {
            **draft_answers,
            q2["id"]: "Once replicated to a majority quorum of cluster servers.",
        }
        sub_res = client_a.post(
            f"/api/v1/assessments/attempts/{attempt_id}/submit",
            headers={"X-CSRF-Token": csrf_a},
            json={
                "answers": final_answers,
                "flagged_question_ids": [q2["id"]],
                "timed_out": False,
            },
        )
        assert sub_res.status_code == 200
        report = sub_res.json()
        assert report["status"] == "SUBMITTED"
        assert pytest.approx(report["score_percent"], rel=1e-2) == 66.7
        assert len(report["responses"]) == 3
        assert report["responses"][0]["correct_answer"] == "Randomized election timeouts"
        assert report["responses"][0]["citations"][0]["document_name"] == "raft_notes.pdf"

        # Duplicate submit blocked with 409
        dup_sub = client_a.post(
            f"/api/v1/assessments/attempts/{attempt_id}/submit",
            headers={"X-CSRF-Token": csrf_a},
            json={"answers": final_answers},
        )
        assert dup_sub.status_code == 409

        # 6. Study Planner CRUD + task completion + isolation
        plan_res = client_a.post(
            "/api/v1/planner/plans",
            headers={"X-CSRF-Token": csrf_a},
            json={
                "title": "Midterm Consensus Prep",
                "course_id": course_id,
                "target_date": (date.today() + timedelta(days=7)).isoformat(),
                "daily_target_minutes": 45,
                "weekly_target_hours": 6.0,
            },
        )
        assert plan_res.status_code == 201
        plan_id = plan_res.json()["id"]

        task_res = client_a.post(
            f"/api/v1/planner/plans/{plan_id}/tasks",
            headers={"X-CSRF-Token": csrf_a},
            json={
                "title": "Revise Raft Safety",
                "topic": "Raft Safety",
                "due_date": date.today().isoformat(),
                "estimated_minutes": 30,
                "priority": "high",
            },
        )
        assert task_res.status_code == 201
        task_id = task_res.json()["id"]

        done_task = client_a.patch(
            f"/api/v1/planner/tasks/{task_id}",
            headers={"X-CSRF-Token": csrf_a},
            json={"status": "COMPLETED"},
        )
        assert done_task.status_code == 200
        assert done_task.json()["status"] == "COMPLETED"
        assert done_task.json()["completed_at"] is not None

        assert (
            client_b.delete(
                f"/api/v1/planner/plans/{plan_id}", headers={"X-CSRF-Token": csrf_b}
            ).status_code
            == 403
        )

        # 7. Flashcards manual + AI-generated + FSRS review
        manual_fc = client_a.post(
            "/api/v1/flashcards",
            headers={"X-CSRF-Token": csrf_a},
            json={
                "course_id": course_id,
                "topic": "Quorum",
                "front_question": "What is a Raft majority quorum for 5 nodes?",
                "back_answer": "3 nodes.",
            },
        )
        assert manual_fc.status_code == 201
        fc_id = manual_fc.json()["id"]

        gen_fc = client_a.post(
            "/api/v1/flashcards/generate",
            headers={"X-CSRF-Token": csrf_a},
            json={"course_id": course_id, "topic": "Raft", "count": 2},
        )
        assert gen_fc.status_code == 201
        assert len(gen_fc.json()["items"]) == 2

        rev_res = client_a.post(
            f"/api/v1/flashcards/{fc_id}/review",
            headers={"X-CSRF-Token": csrf_a},
            json={"rating": 4},
        )
        assert rev_res.status_code == 200
        assert rev_res.json()["flashcard"]["review_count"] == 1
        assert rev_res.json()["flashcard"]["is_due"] is False

        assert (
            client_b.post(
                f"/api/v1/flashcards/{fc_id}/review",
                headers={"X-CSRF-Token": csrf_b},
                json={"rating": 3},
            ).status_code
            == 403
        )

        # 8. Live Analytics & Dashboard verification
        analytics_res = client_a.get("/api/v1/analytics/overview")
        assert analytics_res.status_code == 200
        analytics = analytics_res.json()
        assert analytics["total_attempts"] == 1
        assert analytics["study_streak_days"] >= 1
        assert analytics["flashcard_reviews_7d"] == 1
        assert analytics["tasks_completed_7d"] == 1
        assert any(t["topic"] == "Raft Safety" for t in analytics["weak_topics"])
        assert any(
            t["topic"] == "Raft Leader Election" for t in analytics["strong_topics"]
        )
        assert len(analytics["weekly_activity"]) == 7

        dash_res = client_a.get("/api/v1/analytics/dashboard")
        assert dash_res.status_code == 200
        dash = dash_res.json()
        assert dash["enrolled_courses_count"] == 1
        assert dash["completed_assessments_count"] == 1
        assert dash["due_flashcards_count"] == 2
        assert len(dash["recommendations"]) >= 1
    finally:
        app.dependency_overrides.clear()
        if uploaded_doc_id:
            with SessionLocal() as db:
                doc = db.get(Document, uuid.UUID(uploaded_doc_id))
                if doc is not None:
                    try:
                        storage.delete_object(doc.storage_key)
                    except StorageObjectNotFoundError:
                        pass
        with SessionLocal() as cleanup_db:
            for em in (email_a, email_b):
                user = cleanup_db.scalar(select(User).where(User.email == em))
                if user is not None:
                    cleanup_db.delete(user)
            cleanup_db.commit()
