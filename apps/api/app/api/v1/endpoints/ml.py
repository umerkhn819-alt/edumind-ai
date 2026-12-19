import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Query, status

from app.api.deps import CurrentUser, DbSession
from app.schemas.ml import (
    KnowledgeTracingResponse,
    MLOverviewResponse,
    PerformancePredictionResponse,
    RetrainResponse,
    WhatIfSimulationRequest,
    WhatIfSimulationResponse,
)
from app.services import (
    adaptive_path_service,
    knowledge_tracing_service,
    performance_predictor_service,
)
from app.services.document_service import _get_course_with_access

router = APIRouter()


@router.get(
    "/overview",
    response_model=MLOverviewResponse,
    status_code=status.HTTP_200_OK,
    summary="Get Adaptive Learning ML Overview",
)
def get_ml_overview(
    db: DbSession,
    current_user: CurrentUser,
    course_id: uuid.UUID | None = None,
) -> MLOverviewResponse:
    """Return ML performance prediction, BKT concept mastery & timeline, and adaptive path."""
    if course_id is not None:
        _get_course_with_access(db, course_id, current_user.id, require_owner=False)

    kt = knowledge_tracing_service.get_concept_mastery_overview(
        db,
        user_id=current_user.id,
        course_id=course_id,
        auto_backfill=True,
    )
    prediction = performance_predictor_service.predict_student_performance(
        db,
        user_id=current_user.id,
        course_id=course_id,
    )
    adaptive_path = adaptive_path_service.build_adaptive_learning_path(
        db,
        user_id=current_user.id,
        concepts=kt.concepts,
        prediction=prediction,
    )
    return MLOverviewResponse(
        prediction=prediction,
        knowledge_tracing=kt,
        adaptive_path=adaptive_path,
        generated_at=datetime.now(UTC),
    )


@router.get(
    "/predictions",
    response_model=PerformancePredictionResponse,
    status_code=status.HTTP_200_OK,
    summary="Get Academic Performance Predictions",
)
def get_performance_predictions(
    db: DbSession,
    current_user: CurrentUser,
    course_id: uuid.UUID | None = None,
) -> PerformancePredictionResponse:
    """Return overall and per-course ML score forecasts, intervals, and feature impacts."""
    if course_id is not None:
        _get_course_with_access(db, course_id, current_user.id, require_owner=False)

    knowledge_tracing_service.backfill_user_knowledge_states(db, user_id=current_user.id)
    return performance_predictor_service.predict_student_performance(
        db,
        user_id=current_user.id,
        course_id=course_id,
    )


@router.get(
    "/knowledge-tracing",
    response_model=KnowledgeTracingResponse,
    status_code=status.HTTP_200_OK,
    summary="Get Bayesian Knowledge Tracing Mastery States & Timeline",
)
def get_knowledge_tracing(
    db: DbSession,
    current_user: CurrentUser,
    course_id: uuid.UUID | None = None,
    topic: str | None = Query(default=None, max_length=255),
) -> KnowledgeTracingResponse:
    """Return BKT concept mastery probabilities (with decay) and historical snapshots."""
    if course_id is not None:
        _get_course_with_access(db, course_id, current_user.id, require_owner=False)

    return knowledge_tracing_service.get_concept_mastery_overview(
        db,
        user_id=current_user.id,
        course_id=course_id,
        topic=topic,
        auto_backfill=True,
    )


@router.post(
    "/simulate",
    response_model=WhatIfSimulationResponse,
    status_code=status.HTTP_200_OK,
    summary="Simulate What-If Academic Performance Impact",
)
def simulate_performance(
    payload: WhatIfSimulationRequest,
    db: DbSession,
    current_user: CurrentUser,
) -> WhatIfSimulationResponse:
    """Recompute predicted score under hypothetical study habit and mastery targets."""
    if payload.course_id is not None:
        _get_course_with_access(db, payload.course_id, current_user.id, require_owner=False)

    return performance_predictor_service.simulate_performance_change(
        db,
        user_id=current_user.id,
        payload=payload,
    )


@router.post(
    "/retrain",
    response_model=RetrainResponse,
    status_code=status.HTTP_200_OK,
    summary="Retrain Global Performance ML Models",
)
def retrain_ml_models(
    db: DbSession,
    _current_user: CurrentUser,
) -> RetrainResponse:
    """Fit global scikit-learn Ridge and LogisticRegression models on real DB attempts."""
    return performance_predictor_service.train_or_refresh_models(db)
