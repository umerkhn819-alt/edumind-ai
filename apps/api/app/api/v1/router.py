from fastapi import APIRouter

from app.api.v1.endpoints import (
    analytics,
    assessments,
    auth,
    courses,
    documents,
    enrollments,
    flashcards,
    health,
    ml,
    planner,
    tutor,
)

api_router = APIRouter()
api_router.include_router(health.router, tags=["Health"])
api_router.include_router(auth.router, prefix="/auth", tags=["Authentication"])
api_router.include_router(courses.router, prefix="/courses", tags=["Courses"])
api_router.include_router(
    enrollments.router, prefix="/enrollments", tags=["Enrollments"]
)
api_router.include_router(documents.router, tags=["Documents"])
api_router.include_router(tutor.router, prefix="/tutor", tags=["AI Tutor"])
api_router.include_router(
    assessments.router, prefix="/assessments", tags=["Assessments"]
)
api_router.include_router(planner.router, prefix="/planner", tags=["Study Planner"])
api_router.include_router(
    flashcards.router, prefix="/flashcards", tags=["Flashcards"]
)
api_router.include_router(analytics.router, prefix="/analytics", tags=["Analytics"])
api_router.include_router(ml.router, prefix="/ml", tags=["Adaptive Learning ML"])
