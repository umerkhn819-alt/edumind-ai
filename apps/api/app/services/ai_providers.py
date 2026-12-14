import asyncio
import logging
import math
import random
import time
from collections.abc import AsyncIterator, Callable
from typing import Protocol, TypeVar

from google import genai
from google.genai import errors as genai_errors
from google.genai import types
from pydantic import BaseModel

T = TypeVar("T", bound=BaseModel)

from app.core.config import settings

logger = logging.getLogger(__name__)


class AIProviderError(Exception):
    """Base error for cloud AI provider failures without exposing API credentials."""


class AIProviderConfigurationError(AIProviderError):
    """Raised when required cloud AI API credentials are not configured."""


class AIProviderRateLimitError(AIProviderError):
    """Raised when the upstream cloud AI provider rate-limits or exhausts quota."""


class EmbeddingProvider(Protocol):
    """Provider-independent interface for text embedding generation."""

    @property
    def model_name(self) -> str: ...

    @property
    def dimensions(self) -> int: ...

    def is_configured(self) -> bool: ...

    def embed_documents(
        self,
        texts: list[str],
        *,
        title: str | None = None,
    ) -> list[list[float]]: ...

    def embed_query(self, text: str) -> list[float]: ...


class LLMProvider(Protocol):
    """Provider-independent interface for cloud chat completion and streaming."""

    @property
    def model_name(self) -> str: ...

    def is_configured(self) -> bool: ...

    async def generate(
        self,
        *,
        system_instruction: str,
        contents: list[dict[str, str]],
    ) -> str: ...

    async def generate_stream(
        self,
        *,
        system_instruction: str,
        contents: list[dict[str, str]],
    ) -> AsyncIterator[str]: ...

    def generate_structured(
        self,
        *,
        system_instruction: str,
        prompt: str,
        response_schema: type[T],
    ) -> T: ...


def l2_normalize(values: list[float]) -> list[float]:
    """L2-normalize an embedding vector so cosine distance is exact after truncation."""
    norm = math.sqrt(sum(v * v for v in values))
    if norm <= 0.0:
        return values
    return [v / norm for v in values]


def _is_rate_limit_error(exc: Exception) -> bool:
    if isinstance(exc, genai_errors.APIError):
        return exc.code == 429 or "RESOURCE_EXHAUSTED" in str(exc).upper()
    return "429" in str(exc) or "RESOURCE_EXHAUSTED" in str(exc).upper()


def _is_retryable_error(exc: Exception) -> bool:
    if isinstance(exc, genai_errors.APIError):
        return exc.code in {429, 500, 502, 503, 504}
    return isinstance(exc, (TimeoutError, ConnectionError))


def _translate_genai_error(exc: Exception, operation: str) -> AIProviderError:
    if _is_rate_limit_error(exc):
        return AIProviderRateLimitError(
            f"Cloud AI {operation} rate limit exceeded. Please wait briefly and try again."
        )
    if isinstance(exc, genai_errors.APIError):
        return AIProviderError(
            f"Cloud AI {operation} failed (upstream status {exc.code or 'unknown'})."
        )
    return AIProviderError(
        f"Cloud AI {operation} failed ({exc.__class__.__name__})."
    )


def _backoff_delay(attempt: int, base_seconds: float = 1.0) -> float:
    jitter = random.uniform(0.0, 0.35)
    return min(16.0, base_seconds * (2**attempt) + jitter)


class GeminiEmbeddingProvider:
    """Google Gemini API embedding provider using official google-genai SDK."""

    def __init__(
        self,
        *,
        api_key: str | None,
        model: str,
        dimensions: int = 768,
        max_retries: int = 3,
        sleep_fn: Callable[[float], None] = time.sleep,
    ) -> None:
        self._api_key = (api_key or "").strip() or None
        self._model = model
        self._dimensions = dimensions
        self._max_retries = max(0, max_retries)
        self._sleep = sleep_fn
        self._client: genai.Client | None = None

    @property
    def model_name(self) -> str:
        return self._model

    @property
    def dimensions(self) -> int:
        return self._dimensions

    def is_configured(self) -> bool:
        return bool(self._api_key)

    def _get_client(self) -> genai.Client:
        if not self._api_key:
            raise AIProviderConfigurationError(
                "Gemini API key is not configured. Set GEMINI_API_KEY to enable embeddings."
            )
        if self._client is None:
            self._client = genai.Client(api_key=self._api_key)
        return self._client

    def _call_with_retry(
        self,
        *,
        contents: str | list[str],
        task_type: str,
        title: str | None = None,
    ) -> list[list[float]]:
        client = self._get_client()
        config_kwargs: dict[str, object] = {
            "task_type": task_type,
            "output_dimensionality": self._dimensions,
        }
        if title and task_type == "RETRIEVAL_DOCUMENT":
            config_kwargs["title"] = title[:200]
        config = types.EmbedContentConfig(**config_kwargs)  # type: ignore[arg-type]

        last_exc: Exception | None = None
        for attempt in range(self._max_retries + 1):
            try:
                response = client.models.embed_content(
                    model=self._model,
                    contents=contents,
                    config=config,
                )
                embeddings = response.embeddings or []
                vectors: list[list[float]] = []
                for item in embeddings:
                    vals = list(item.values or [])
                    if len(vals) != self._dimensions:
                        raise AIProviderError(
                            f"Expected {self._dimensions}-dimensional embedding, received {len(vals)}."
                        )
                    vectors.append(l2_normalize(vals))
                return vectors
            except AIProviderError:
                raise
            except Exception as exc:
                last_exc = exc
                if attempt < self._max_retries and _is_retryable_error(exc):
                    delay = _backoff_delay(attempt)
                    logger.warning(
                        "Transient Gemini embedding error (attempt %d/%d, %s); retrying in %.2fs",
                        attempt + 1,
                        self._max_retries + 1,
                        exc.__class__.__name__,
                        delay,
                    )
                    self._sleep(delay)
                    continue
                raise _translate_genai_error(exc, "embedding") from exc

        raise _translate_genai_error(
            last_exc or RuntimeError("Unknown embedding failure"),
            "embedding",
        )

    def embed_documents(
        self,
        texts: list[str],
        *,
        title: str | None = None,
    ) -> list[list[float]]:
        if not texts:
            return []
        vectors = self._call_with_retry(
            contents=texts,
            task_type="RETRIEVAL_DOCUMENT",
            title=title,
        )
        if len(vectors) != len(texts):
            raise AIProviderError(
                f"Embedding count mismatch: sent {len(texts)}, received {len(vectors)}."
            )
        return vectors

    def embed_query(self, text: str) -> list[float]:
        cleaned = text.strip()
        if not cleaned:
            raise AIProviderError("Cannot generate query embedding for empty text.")
        vectors = self._call_with_retry(
            contents=cleaned,
            task_type="RETRIEVAL_QUERY",
        )
        if not vectors:
            raise AIProviderError("Embedding provider returned an empty vector list.")
        return vectors[0]


def _build_genai_contents(contents: list[dict[str, str]]) -> list[types.Content]:
    mapped: list[types.Content] = []
    for item in contents:
        role = "model" if item["role"] == "assistant" else "user"
        mapped.append(
            types.Content(
                role=role,
                parts=[types.Part.from_text(text=item["content"])],
            )
        )
    return mapped


class GeminiLLMProvider:
    """Google Gemini API chat completion and streaming provider."""

    def __init__(
        self,
        *,
        api_key: str | None,
        model: str,
        max_retries: int = 2,
    ) -> None:
        self._api_key = (api_key or "").strip() or None
        self._model = model
        self._max_retries = max(0, max_retries)
        self._client: genai.Client | None = None

    @property
    def model_name(self) -> str:
        return self._model

    def is_configured(self) -> bool:
        return bool(self._api_key)

    def _get_client(self) -> genai.Client:
        if not self._api_key:
            raise AIProviderConfigurationError(
                "Gemini API key is not configured. Set GEMINI_API_KEY to enable the AI Tutor."
            )
        if self._client is None:
            self._client = genai.Client(api_key=self._api_key)
        return self._client

    async def generate(
        self,
        *,
        system_instruction: str,
        contents: list[dict[str, str]],
    ) -> str:
        chunks: list[str] = []
        async for piece in self.generate_stream(
            system_instruction=system_instruction,
            contents=contents,
        ):
            chunks.append(piece)
        return "".join(chunks).strip()

    async def generate_stream(
        self,
        *,
        system_instruction: str,
        contents: list[dict[str, str]],
    ) -> AsyncIterator[str]:
        client = self._get_client()
        genai_contents = _build_genai_contents(contents)
        config = types.GenerateContentConfig(
            system_instruction=system_instruction,
            temperature=0.2,
        )

        response_stream = None
        last_exc: Exception | None = None
        for attempt in range(self._max_retries + 1):
            try:
                response_stream = await client.aio.models.generate_content_stream(
                    model=self._model,
                    contents=genai_contents,
                    config=config,
                )
                break
            except Exception as exc:
                last_exc = exc
                if attempt < self._max_retries and _is_retryable_error(exc):
                    delay = _backoff_delay(attempt)
                    logger.warning(
                        "Transient Gemini generation error (attempt %d/%d, %s); retrying in %.2fs",
                        attempt + 1,
                        self._max_retries + 1,
                        exc.__class__.__name__,
                        delay,
                    )
                    await asyncio.sleep(delay)
                    continue
                raise _translate_genai_error(exc, "generation") from exc

        if response_stream is None:
            raise _translate_genai_error(
                last_exc or RuntimeError("Unknown generation failure"),
                "generation",
            )

        try:
            async for chunk in response_stream:
                text = getattr(chunk, "text", None)
                if text:
                    yield text
        except Exception as exc:
            raise _translate_genai_error(exc, "streaming") from exc

    def generate_structured(
        self,
        *,
        system_instruction: str,
        prompt: str,
        response_schema: type[T],
    ) -> T:
        client = self._get_client()
        config = types.GenerateContentConfig(
            system_instruction=system_instruction,
            temperature=0.2,
            response_mime_type="application/json",
            response_schema=response_schema,
        )

        last_exc: Exception | None = None
        for attempt in range(self._max_retries + 1):
            try:
                response = client.models.generate_content(
                    model=self._model,
                    contents=prompt,
                    config=config,
                )
                parsed = getattr(response, "parsed", None)
                if isinstance(parsed, response_schema):
                    return parsed
                raw_text = getattr(response, "text", None)
                if raw_text:
                    return response_schema.model_validate_json(raw_text)
                raise AIProviderError("Cloud AI returned an empty structured response.")
            except AIProviderError:
                raise
            except Exception as exc:
                last_exc = exc
                if attempt < self._max_retries and _is_retryable_error(exc):
                    delay = _backoff_delay(attempt)
                    logger.warning(
                        "Transient Gemini structured generation error (attempt %d/%d, %s); retrying in %.2fs",
                        attempt + 1,
                        self._max_retries + 1,
                        exc.__class__.__name__,
                        delay,
                    )
                    time.sleep(delay)
                    continue
                raise _translate_genai_error(exc, "structured generation") from exc

        raise _translate_genai_error(
            last_exc or RuntimeError("Unknown structured generation failure"),
            "structured generation",
        )


def get_embedding_provider() -> EmbeddingProvider:
    """FastAPI dependency returning the configured cloud embedding provider."""
    return GeminiEmbeddingProvider(
        api_key=settings.GEMINI_API_KEY,
        model=settings.GEMINI_EMBEDDING_MODEL,
        dimensions=settings.GEMINI_EMBEDDING_DIM,
        max_retries=settings.EMBEDDING_MAX_RETRIES,
    )


def get_llm_provider() -> LLMProvider:
    """FastAPI dependency returning the configured cloud LLM provider."""
    return GeminiLLMProvider(
        api_key=settings.GEMINI_API_KEY,
        model=settings.GEMINI_LLM_MODEL,
    )
