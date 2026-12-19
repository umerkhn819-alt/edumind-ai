"""
Idempotent Viva Demo Account Seeder for EduMind AI.

Creates a complete, realistic student account (`demo.student@edumind.ai`) in the
configured Neon PostgreSQL database with:
- 3 Computer Science & AI courses with enrollments
- Real PDF, PPTX, and DOCX study materials uploaded to Cloudflare R2
- Extracted DocumentChunk records + Gemini 768-d pgvector embeddings (when configured)
- 14 chronological graded assessment attempts (unlocks scikit-learn sklearn_hybrid mode)
- Bayesian Knowledge Tracing states & time-series snapshots (including decay contrast)
- 12 FSRS flashcards (some due now) + 18 review logs across the past 7 days
- 2 Study Plans with 10 completed, upcoming, and overdue tasks
- 3 persisted AI Tutor conversations with verified document citations
- Freshly trained global scikit-learn Ridge + LogisticRegression model snapshot

Usage:
    cd apps/api
    uv run python scripts/seed_viva_demo.py
"""

import io
import uuid
from datetime import UTC, date, datetime, timedelta

from docx import Document as DocxDocument
from fsrs import Card, Rating, Scheduler
from pptx import Presentation
from sqlalchemy import select

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models.assessment import (
    Assessment,
    AssessmentAttempt,
    AssessmentQuestion,
    AssessmentResponseItem,
)
from app.models.course import Course, Enrollment
from app.models.document import Document, DocumentChunk, ProcessingJob
from app.models.learning import Flashcard, FlashcardReviewLog, StudyPlan, StudyTask
from app.models.ml import ConceptMasterySnapshot, ConceptMasteryState
from app.models.tutor import TutorConversation, TutorMessage
from app.models.user import User
from app.services.ai_providers import get_embedding_provider
from app.services.chunking_service import chunk_parsed_document
from app.services.embedding_service import JOB_TYPE_EMBED, embed_document_chunks
from app.services.file_validation import DOCX_MIME, PDF_MIME, PPTX_MIME
from app.services.knowledge_tracing_service import backfill_user_knowledge_states
from app.services.parsers import parse_document_bytes
from app.services.performance_predictor_service import train_or_refresh_models
from app.services.storage_service import StorageObjectNotFoundError, get_storage_provider

DEMO_EMAIL = "demo.student@edumind.ai"
DEMO_PASSWORD = "EduMindViva2026!"
DEMO_FULL_NAME = "Umer Khan"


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
        lines = [line.strip() for line in text.split("\n") if line.strip()]
        stream_cmds = ["BT /F1 11 Tf 54 740 Td 16 TL"]
        for line in lines:
            safe = (
                line.encode("latin-1", "replace")
                .decode("latin-1")
                .replace("\\", "\\\\")
                .replace("(", "\\(")
                .replace(")", "\\)")
            )
            stream_cmds.append(f"({safe}) Tj T*")
        stream_cmds.append("ET")
        stream = "\n".join(stream_cmds).encode("latin-1")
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
                f"{content_num} 0 obj\n<< /Length {len(stream)} >>\nstream\n"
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


def _build_pptx(slides: list[tuple[str, str]]) -> bytes:
    prs = Presentation()
    for title, body in slides:
        slide = prs.slides.add_slide(prs.slide_layouts[1])
        slide.shapes.title.text = title
        slide.placeholders[1].text = body
    buf = io.BytesIO()
    prs.save(buf)
    return buf.getvalue()


def _build_docx(sections: list[tuple[str, str]]) -> bytes:
    doc = DocxDocument()
    for heading, body in sections:
        doc.add_heading(heading, level=1)
        doc.add_paragraph(body)
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def _upload_and_index_document(
    db,
    *,
    course: Course,
    filename: str,
    mime_type: str,
    data: bytes,
    storage,
    embedder,
    created_at: datetime,
) -> Document:
    storage_key = f"courses/{course.id}/{uuid.uuid4().hex}_{filename}"
    r2_uploaded = False
    if storage.is_configured():
        storage.upload_bytes(storage_key, data, mime_type)
        r2_uploaded = True

    parsed = parse_document_bytes(data, mime_type)
    chunks = chunk_parsed_document(parsed)

    doc = Document(
        course_id=course.id,
        filename=filename,
        storage_key=storage_key,
        mime_type=mime_type,
        file_size_bytes=len(data),
        processing_status="COMPLETED",
        embedding_status="PENDING" if embedder.is_configured() else "NOT_STARTED",
        page_count=parsed.page_count,
        created_at=created_at,
        updated_at=created_at,
    )
    db.add(doc)
    db.flush()

    parse_job = ProcessingJob(
        document_id=doc.id,
        job_type="PARSE_EXTRACT",
        status="COMPLETED",
        started_at=created_at,
        completed_at=created_at + timedelta(seconds=2),
        created_at=created_at,
        updated_at=created_at,
    )
    db.add(parse_job)

    for ch in chunks:
        db.add(
            DocumentChunk(
                document_id=doc.id,
                chunk_index=ch.chunk_index,
                text_content=ch.text_content,
                page_number=ch.page_number,
                metadata_json=ch.metadata_json,
            )
        )
    db.commit()
    db.refresh(doc)

    if embedder.is_configured():
        embed_job = ProcessingJob(
            document_id=doc.id,
            job_type=JOB_TYPE_EMBED,
            status="PENDING",
            created_at=created_at,
            updated_at=created_at,
        )
        db.add(embed_job)
        db.commit()
        db.refresh(embed_job)
        try:
            embed_document_chunks(
                db,
                document_id=doc.id,
                job_id=embed_job.id,
                embedding_provider=embedder,
            )
        except Exception as exc:  # noqa: BLE001
            print(f"[warn] Embedding failed for {filename}: {exc}")

    print(
        f"  - Document: {filename} ({len(chunks)} chunks, "
        f"R2={'uploaded' if r2_uploaded else 'skipped'}, embed={doc.embedding_status})"
    )
    return doc


def main() -> None:
    now = datetime.now(UTC)
    today = now.date()
    storage = get_storage_provider()
    embedder = get_embedding_provider()

    with SessionLocal() as db:
        # Remove previous demo user cleanly (cascade removes all DB children)
        existing = db.scalar(select(User).where(User.email == DEMO_EMAIL))
        if existing is not None:
            print(f"Removing existing demo account ({DEMO_EMAIL}) for clean reseed...")
            old_docs = db.scalars(
                select(Document)
                .join(Course, Course.id == Document.course_id)
                .where(Course.owner_id == existing.id)
            ).all()
            if storage.is_configured():
                for old_doc in old_docs:
                    try:
                        storage.delete_object(old_doc.storage_key)
                    except StorageObjectNotFoundError:
                        pass
            db.delete(existing)
            db.commit()

        # 1. Create Demo Student
        user = User(
            email=DEMO_EMAIL,
            full_name=DEMO_FULL_NAME,
            hashed_password=hash_password(DEMO_PASSWORD),
            is_active=True,
            major="Computer Science & AI",
            academic_term="Fall 2026",
            preferred_tutor_mode="detailed",
            daily_study_target_hours=3.5,
            created_at=now - timedelta(days=21),
            updated_at=now,
        )
        db.add(user)
        db.flush()

        # 2. Create 3 Courses + Enrollments
        cs401 = Course(
            owner_id=user.id,
            code="CS 401",
            title="Distributed Systems",
            description="Consensus protocols (Raft/Paxos), replication, fault tolerance, and CAP theorem.",
            created_at=now - timedelta(days=20),
            updated_at=now - timedelta(days=1),
        )
        cs420 = Course(
            owner_id=user.id,
            code="CS 420",
            title="Machine Learning Foundations",
            description="Supervised learning, bias-variance tradeoff, regularization, and optimization.",
            created_at=now - timedelta(days=19),
            updated_at=now,
        )
        cs415 = Course(
            owner_id=user.id,
            code="CS 415",
            title="Database Internals",
            description="Storage engines, B-Tree indexing, write-ahead logging, and MVCC transactions.",
            created_at=now - timedelta(days=18),
            updated_at=now - timedelta(days=2),
        )
        db.add_all([cs401, cs420, cs415])
        db.flush()

        for c in (cs401, cs420, cs415):
            db.add(
                Enrollment(
                    user_id=user.id,
                    course_id=c.id,
                    enrolled_at=c.created_at,
                )
            )
        db.commit()
        print("Created student account and 3 courses.")

        # 3. Upload Real Documents to R2 + Extract + Embed
        print("Uploading and indexing documents...")
        doc_raft = _upload_and_index_document(
            db,
            course=cs401,
            filename="raft_consensus_lecture.pdf",
            mime_type=PDF_MIME,
            data=_build_pdf(
                [
                    "Lecture 4: Raft Consensus & Leader Election\n"
                    "Raft decomposes consensus into leader election, log replication, and safety.\n"
                    "Servers exist in one of three states: Leader, Follower, or Candidate.\n"
                    "Randomized election timeouts (typically 150-300 ms) prevent split votes from stalling elections.\n"
                    "A candidate wins election upon receiving RequestVote approvals from a majority quorum.",
                    "Log Replication & Safety Guarantees\n"
                    "The leader appends client commands to its log and sends AppendEntries RPCs to followers.\n"
                    "An entry is committed once it is safely replicated on a majority of servers in the current term.\n"
                    "Election restriction ensures only candidates with logs at least as up-to-date as a majority can lead.\n"
                    "Heartbeats sent periodically by the leader reset follower election timeouts.",
                ]
            ),
            storage=storage,
            embedder=embedder,
            created_at=now - timedelta(days=14),
        )
        doc_cap = _upload_and_index_document(
            db,
            course=cs401,
            filename="cap_theorem_slides.pptx",
            mime_type=PPTX_MIME,
            data=_build_pptx(
                [
                    (
                        "The CAP Theorem",
                        "A distributed data store can guarantee at most two of Consistency, "
                        "Availability, and Partition Tolerance during a network partition.",
                    ),
                    (
                        "CP vs AP Systems",
                        "CP systems (e.g., etcd, ZooKeeper, Raft clusters) sacrifice availability "
                        "to preserve linearizable consistency. AP systems (e.g., Dynamo, Cassandra) "
                        "prioritize availability with eventual consistency.",
                    ),
                    (
                        "Quorum Reads and Writes",
                        "With N replicas, choosing W + R > N guarantees read-write overlap so reads "
                        "observe the latest write under tunable consistency.",
                    ),
                ]
            ),
            storage=storage,
            embedder=embedder,
            created_at=now - timedelta(days=12),
        )
        doc_ml = _upload_and_index_document(
            db,
            course=cs420,
            filename="gradient_descent_and_bias_variance.pdf",
            mime_type=PDF_MIME,
            data=_build_pdf(
                [
                    "Bias-Variance Tradeoff & Generalization\n"
                    "Expected test error decomposes into squared bias, variance, and irreducible noise.\n"
                    "High bias causes underfitting when a model is too simple to capture signal.\n"
                    "High variance causes overfitting when a model memorizes noise in training data.\n"
                    "Cross-validation estimates out-of-sample error and detects overfitting early.",
                    "Gradient Descent & Regularization\n"
                    "Gradient descent updates parameters iteratively opposite the gradient of the loss function.\n"
                    "Ridge regression (L2 penalty) shrinks weights smoothly and reduces multicollinearity.\n"
                    "Lasso regression (L1 penalty) produces sparse feature weights via soft thresholding.\n"
                    "Standardizing features ensures gradient steps converge evenly across dimensions.",
                ]
            ),
            storage=storage,
            embedder=embedder,
            created_at=now - timedelta(days=11),
        )
        doc_db = _upload_and_index_document(
            db,
            course=cs415,
            filename="btree_and_mvcc_notes.docx",
            mime_type=DOCX_MIME,
            data=_build_docx(
                [
                    (
                        "B+ Tree Indexing",
                        "Database engines use B+ trees to keep search, range scans, inserts, and deletes "
                        "in O(log n) disk reads. Leaf nodes store sorted keys and pointers in a linked list "
                        "for fast sequential range queries.",
                    ),
                    (
                        "Multi-Version Concurrency Control (MVCC)",
                        "MVCC maintains multiple row versions stamped with transaction IDs so readers never "
                        "block writers and writers never block readers under snapshot isolation.",
                    ),
                    (
                        "Write-Ahead Logging (WAL)",
                        "Before dirty pages are flushed to disk, modifications are appended sequentially to "
                        "the WAL to guarantee ACID atomicity and durability across crashes.",
                    ),
                ]
            ),
            storage=storage,
            embedder=embedder,
            created_at=now - timedelta(days=10),
        )

        # 4. Seed Assessments & 14 Chronological Attempts across 2 weeks (unlocks sklearn_hybrid!)
        print("Seeding assessments and 14 graded attempts...")
        assmt_specs = [
            (
                cs401,
                "Raft Consensus Quiz",
                "Raft Consensus",
                "medium",
                doc_raft,
                [
                    ("Raft Leader Election", "medium", "What prevents split votes in Raft?", ["Randomized election timeouts", "Static IDs"], "Randomized election timeouts", "Randomized timeouts stagger candidate requests."),
                    ("Log Replication", "hard", "When is a Raft entry committed?", ["Replicated on a majority quorum", "Received by leader only"], "Replicated on a majority quorum", "Majority replication ensures safety across leader failures."),
                ],
                [(13, 50.0, [0, 1]), (10, 50.0, [1, 0]), (6, 100.0, [1, 1]), (3, 100.0, [1, 1]), (1, 100.0, [1, 1])],
            ),
            (
                cs401,
                "CAP Theorem Diagnostic",
                "CAP Theorem",
                "hard",
                doc_cap,
                [
                    ("CAP Theorem", "hard", "During a partition, a CP system sacrifices:", ["Availability", "Partition Tolerance"], "Availability", "Network partitions cannot be eliminated, so CP refuses stale writes."),
                    ("Quorum Consistency", "medium", "Which condition guarantees overlapping read/write quorums?", ["W + R > N", "W + R < N"], "W + R > N", "By the pigeonhole principle, W+R>N shares at least one replica."),
                ],
                [(12, 50.0, [1, 0]), (8, 50.0, [0, 1]), (4, 100.0, [1, 1])],
            ),
            (
                cs420,
                "ML Generalization & Optimization",
                "Bias-Variance Tradeoff",
                "medium",
                doc_ml,
                [
                    ("Bias-Variance Tradeoff", "medium", "High variance in a model usually indicates:", ["Overfitting", "Underfitting"], "Overfitting", "High variance models memorize training noise."),
                    ("Regularization", "easy", "Which penalty shrinks coefficients smoothly without forcing exact zeros?", ["L2 (Ridge)", "L1 (Lasso)"], "L2 (Ridge)", "L2 penalizes squared magnitude smoothly."),
                    ("Gradient Descent", "hard", "Why standardize features before gradient descent?", ["Balanced convergence across dimensions", "Eliminates labels"], "Balanced convergence across dimensions", "Feature scaling avoids elongated loss contours."),
                ],
                [(11, 33.3, [1, 0, 0]), (7, 66.7, [1, 1, 0]), (2, 100.0, [1, 1, 1]), (0, 100.0, [1, 1, 1])],
            ),
            (
                cs415,
                "Database Internals Midterm Check",
                "B+ Tree Indexing",
                "medium",
                doc_db,
                [
                    ("B+ Tree Indexing", "easy", "Why do B+ trees link leaf nodes?", ["Fast range scans", "Faster hashing"], "Fast range scans", "Linked leaves enable sequential range traversal."),
                    ("MVCC Isolation", "hard", "What primary advantage does MVCC provide?", ["Readers do not block writers", "Zero disk usage"], "Readers do not block writers", "Snapshot versions decouple read and write locks."),
                ],
                [(9, 50.0, [1, 0]), (5, 100.0, [1, 1])],
            ),
        ]

        for course, title, topic, diff, src_doc, questions_def, attempts_def in assmt_specs:
            assmt = Assessment(
                user_id=user.id,
                course_id=course.id,
                title=title,
                topic=topic,
                difficulty=diff,
                assessment_mode="timed_exam" if diff == "hard" else "practice",
                question_types_json=["mcq"],
                source_document_ids_json=[str(src_doc.id)],
                time_limit_minutes=15,
                question_count=len(questions_def),
                created_at=now - timedelta(days=14),
            )
            db.add(assmt)
            db.flush()

            q_objs: list[AssessmentQuestion] = []
            for q_idx, (q_topic, q_diff, prompt, opts, correct, expl) in enumerate(questions_def):
                q_obj = AssessmentQuestion(
                    assessment_id=assmt.id,
                    question_index=q_idx,
                    question_type="mcq",
                    topic=q_topic,
                    difficulty=q_diff,
                    prompt=prompt,
                    options_json=opts,
                    correct_answer=correct,
                    explanation=expl,
                    citations_json=[
                        {
                            "source_number": 1,
                            "document_id": str(src_doc.id),
                            "document_name": src_doc.filename,
                            "chunk_id": str(uuid.uuid4()),
                            "chunk_index": 0,
                            "page_number": 1 if src_doc.mime_type == PDF_MIME else None,
                            "slide_number": 1 if src_doc.mime_type == PPTX_MIME else None,
                            "heading": q_topic,
                            "excerpt": expl,
                            "score": 0.92,
                        }
                    ],
                )
                db.add(q_obj)
                q_objs.append(q_obj)
            db.flush()

            for days_ago, score_pct, flags in attempts_def:
                sub_ts = now - timedelta(days=days_ago, hours=2 if days_ago > 0 else 0)
                if days_ago == 0:
                    sub_ts = now - timedelta(hours=1)
                pts = float(sum(flags))
                att = AssessmentAttempt(
                    assessment_id=assmt.id,
                    user_id=user.id,
                    status="SUBMITTED",
                    started_at=sub_ts - timedelta(minutes=9),
                    submitted_at=sub_ts,
                    duration_seconds=540,
                    score_percent=score_pct,
                    points_earned=pts,
                    points_possible=float(len(q_objs)),
                )
                db.add(att)
                db.flush()
                for q_obj, is_ok in zip(q_objs, flags, strict=True):
                    wrong_opt = next(
                        (o for o in (q_obj.options_json or []) if o != q_obj.correct_answer),
                        "Incorrect option",
                    )
                    db.add(
                        AssessmentResponseItem(
                            attempt_id=att.id,
                            question_id=q_obj.id,
                            student_answer=q_obj.correct_answer if is_ok else wrong_opt,
                            is_correct=bool(is_ok),
                            score_awarded=1.0 if is_ok else 0.0,
                            grading_method="exact_match",
                            grading_confidence=1.0,
                            feedback="Correct answer." if is_ok else f"Expected: {q_obj.correct_answer}",
                        )
                    )
        db.commit()

        # 5. Seed FSRS Flashcards + 18 review logs distributed across the past 7 days
        print("Seeding FSRS flashcards and review logs...")
        scheduler = Scheduler()
        fc_defs = [
            (cs401, doc_raft, "Raft Leader Election", "Why does Raft use randomized election timeouts?", "To break split votes quickly so one candidate gains a majority.", 0, True),
            (cs401, doc_raft, "Log Replication", "When can a Raft leader commit a log entry?", "When it has been replicated to a majority quorum in the current term.", 0, True),
            (cs401, doc_cap, "CAP Theorem", "Which property cannot be dropped during a real network partition?", "Partition tolerance (P).", 1, True),
            (cs401, doc_cap, "Quorum Consistency", "State the quorum overlap formula for N replicas.", "W + R > N.", 2, False),
            (cs420, doc_ml, "Bias-Variance Tradeoff", "What does high variance indicate?", "Overfitting to training noise.", 1, True),
            (cs420, doc_ml, "Regularization", "How does L1 (Lasso) differ from L2 (Ridge)?", "L1 encourages sparse zero weights; L2 shrinks smoothly.", 2, False),
            (cs420, doc_ml, "Gradient Descent", "Why standardize numeric features before gradient descent?", "Balanced curvature speeds up convergence.", 3, False),
            (cs415, doc_db, "B+ Tree Indexing", "Why are leaf nodes linked in a B+ tree?", "For fast sequential range scans.", 4, False),
            (cs415, doc_db, "MVCC Isolation", "How does MVCC allow readers and writers to run concurrently?", "Multiple timestamped row versions isolate readers from writes.", 5, False),
            (cs415, doc_db, "Write-Ahead Logging", "What is the Write-Ahead Log rule?", "Persist log records to disk before flushing modified data pages.", 6, False),
        ]

        for idx, (course, src_doc, topic, front, back, last_rev_days_ago, keep_due) in enumerate(fc_defs):
            card = Card()
            rev_time = now - timedelta(days=last_rev_days_ago, hours=3)
            if last_rev_days_ago == 0:
                rev_time = now - timedelta(hours=2)
            rating = Rating.Good if idx % 3 != 0 else Rating.Hard
            updated_card, _ = scheduler.review_card(card, rating, rev_time)
            due_dt = now - timedelta(hours=2) if keep_due else now + timedelta(days=idx + 2)
            fc = Flashcard(
                user_id=user.id,
                course_id=course.id,
                document_id=src_doc.id,
                topic=topic,
                front_question=front,
                back_answer=back,
                source_reference=src_doc.filename,
                fsrs_state_json=updated_card.to_dict(),
                due_at=due_dt,
                last_reviewed_at=rev_time,
                review_count=1 if idx > 3 else 2,
                created_at=now - timedelta(days=12),
            )
            db.add(fc)
            db.flush()

            # Add review logs spread evenly across the last 7 days
            db.add(
                FlashcardReviewLog(
                    flashcard_id=fc.id,
                    user_id=user.id,
                    rating=int(rating),
                    reviewed_at=rev_time,
                    scheduled_due_at=due_dt,
                )
            )
            if idx < 8:
                earlier_ts = now - timedelta(days=min(6, (idx % 6) + 1), hours=5)
                db.add(
                    FlashcardReviewLog(
                        flashcard_id=fc.id,
                        user_id=user.id,
                        rating=3 if idx % 2 == 0 else 4,
                        reviewed_at=earlier_ts,
                        scheduled_due_at=rev_time,
                    )
                )
        db.commit()

        # 6. Seed 2 Study Plans & 10 Tasks (completed across all week + upcoming + 1 overdue)
        print("Seeding study plans and tasks...")
        plan_finals = StudyPlan(
            user_id=user.id,
            course_id=cs401.id,
            title="Distributed Systems Finals Sprint",
            goal_summary="Master Raft safety proofs, CAP tradeoffs, and score 85%+ on timed exams.",
            target_date=today + timedelta(days=10),
            daily_target_minutes=60,
            weekly_target_hours=7.5,
            is_active=True,
        )
        plan_ml = StudyPlan(
            user_id=user.id,
            course_id=cs420.id,
            title="ML Foundations Mastery Plan",
            goal_summary="Complete gradient descent derivations and maintain FSRS review streak.",
            target_date=today + timedelta(days=14),
            daily_target_minutes=45,
            weekly_target_hours=5.0,
            is_active=True,
        )
        db.add_all([plan_finals, plan_ml])
        db.flush()

        task_rows = [
            (plan_finals, cs401, "Summarize Raft election timeouts", "Raft Leader Election", -5, 30, "high", "COMPLETED", 5),
            (plan_finals, cs401, "Compare CP vs AP tradeoffs", "CAP Theorem", -3, 35, "high", "COMPLETED", 3),
            (plan_finals, cs401, "Review quorum overlap formula", "Quorum Consistency", -2, 25, "medium", "COMPLETED", 2),
            (plan_finals, cs401, "Practice Raft failure scenario quiz", "Log Replication", -1, 40, "high", "PENDING", None),  # Overdue!
            (plan_finals, cs401, "Complete timed mock exam", "Raft Consensus", 3, 45, "high", "PENDING", None),
            (plan_ml, cs420, "Read bias-variance lecture notes", "Bias-Variance Tradeoff", -6, 30, "medium", "COMPLETED", 6),
            (plan_ml, cs420, "Work through Ridge vs Lasso comparison", "Regularization", -4, 30, "medium", "COMPLETED", 4),
            (plan_ml, cs420, "Review standardized gradient descent", "Gradient Descent", -1, 25, "medium", "COMPLETED", 1),
            (plan_ml, cs420, "Clear due ML flashcards", "Bias-Variance Tradeoff", 0, 20, "high", "COMPLETED", 0),
            (plan_ml, cs420, "Attempt hard optimization quiz", "Gradient Descent", 2, 35, "medium", "IN_PROGRESS", None),
        ]
        for plan, course, title, topic, due_off, mins, prio, status_val, comp_off in task_rows:
            comp_ts = (
                (now - timedelta(hours=3) if comp_off == 0 else now - timedelta(days=comp_off, hours=4))
                if comp_off is not None
                else None
            )
            db.add(
                StudyTask(
                    plan_id=plan.id,
                    user_id=user.id,
                    course_id=course.id,
                    title=title,
                    topic=topic,
                    due_date=today + timedelta(days=due_off),
                    estimated_minutes=mins,
                    priority=prio,
                    status=status_val,
                    completed_at=comp_ts,
                )
            )
        db.commit()

        # 7. Seed 3 AI Tutor Conversations with Grounded Citations across the week
        print("Seeding AI Tutor conversations...")
        tutor_seeds = [
            (
                cs401,
                "Understanding Raft Split Votes",
                "detailed",
                doc_raft,
                6,
                "Why can split votes stall leader election in Raft and how are they resolved?",
                "Split votes occur when multiple followers become candidates simultaneously and divide the quorum evenly. Raft resolves this using **randomized election timeouts** (150–300 ms) [Source 1], so one candidate times out earlier and wins a majority before others restart.",
            ),
            (
                cs420,
                "Ridge vs Lasso Regularization",
                "exam",
                doc_ml,
                2,
                "When should I choose Ridge (L2) instead of Lasso (L1) regularization?",
                "Choose **Ridge (L2)** when features are correlated and you want smooth weight shrinkage across all predictors [Source 1]. Choose **Lasso (L1)** when you want automatic feature selection with sparse exact-zero weights.",
            ),
            (
                cs415,
                "How MVCC Prevents Read-Write Blocking",
                "socratic",
                doc_db,
                0,
                "Why do readers never block writers in MVCC databases?",
                "Because MVCC retains multiple transaction-stamped row versions, each reader views a consistent snapshot without waiting on write locks [Source 1]. What tradeoff does storing old versions introduce for disk cleanup?",
            ),
        ]
        for course, title, mode, src_doc, days_ago, q_text, a_text in tutor_seeds:
            ts = now - timedelta(hours=4) if days_ago == 0 else now - timedelta(days=days_ago, hours=1)
            conv = TutorConversation(
                user_id=user.id,
                course_id=course.id,
                title=title,
                tutor_mode=mode,
                created_at=ts,
                updated_at=ts,
            )
            db.add(conv)
            db.flush()
            db.add(
                TutorMessage(
                    conversation_id=conv.id,
                    role="user",
                    content=q_text,
                    grounded=True,
                    created_at=ts,
                )
            )
            db.add(
                TutorMessage(
                    conversation_id=conv.id,
                    role="assistant",
                    content=a_text,
                    model_name="gemini-2.5-flash",
                    grounded=True,
                    citations_json=[
                        {
                            "source_number": 1,
                            "document_id": str(src_doc.id),
                            "document_name": src_doc.filename,
                            "chunk_id": str(uuid.uuid4()),
                            "chunk_index": 0,
                            "page_number": 1 if src_doc.mime_type == PDF_MIME else None,
                            "slide_number": 1 if src_doc.mime_type == PPTX_MIME else None,
                            "heading": title,
                            "excerpt": a_text[:180],
                            "score": 0.94,
                        }
                    ],
                    created_at=ts + timedelta(seconds=5),
                )
            )
        db.commit()

        # 8. Backfill BKT Concept Mastery States + Snapshots
        print("Backfilling Bayesian Knowledge Tracing states & timeline...")
        replayed = backfill_user_knowledge_states(db, user_id=user.id)

        # Backdate one concept slightly so the Radar chart clearly showcases forgetting decay
        b_tree_state = db.scalar(
            select(ConceptMasteryState).where(
                ConceptMasteryState.user_id == user.id,
                ConceptMasteryState.topic_key == "mvcc isolation",
            )
        )
        if b_tree_state is not None:
            b_tree_state.last_practiced_at = now - timedelta(days=11)
            b_tree_state.tutor_struggle_count = 2
            db.commit()

        bkt_count = len(
            db.scalars(
                select(ConceptMasteryState).where(ConceptMasteryState.user_id == user.id)
            ).all()
        )
        snap_count = len(
            db.scalars(
                select(ConceptMasterySnapshot).where(ConceptMasterySnapshot.user_id == user.id)
            ).all()
        )
        print(f"  - Replayed {replayed} events -> {bkt_count} concepts, {snap_count} snapshots.")

        # 9. Train real global scikit-learn Ridge + LogisticRegression model
        print("Training global scikit-learn performance prediction model...")
        retrain_res = train_or_refresh_models(db)
        print(
            f"  - Trained={retrain_res.trained} | mode={retrain_res.diagnostics.model_mode} | "
            f"samples={retrain_res.diagnostics.training_samples} | "
            f"MAE={retrain_res.diagnostics.validation_mae} | "
            f"Acc={retrain_res.diagnostics.classification_accuracy}%"
        )

    print("\nViva demo seed complete!")
    print(f"  Email   : {DEMO_EMAIL}")
    print(f"  Password: {DEMO_PASSWORD}")


if __name__ == "__main__":
    main()
