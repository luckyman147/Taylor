"""LLM configuration endpoints."""

import json
import logging
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, HTTPException

from app.config import settings
from app.llm import check_llm_health, LLMConfig, resolve_api_key
from app.schemas import (
    LLMConfigRequest,
    LLMConfigResponse,
    FeatureConfigRequest,
    FeatureConfigResponse,
    FeaturePromptsRequest,
    FeaturePromptsResponse,
    LanguageConfigRequest,
    LanguageConfigResponse,
    PromptConfigRequest,
    PromptConfigResponse,
    PromptOption,
    ApiKeyProviderStatus,
    ApiKeyStatusResponse,
    ApiKeysUpdateRequest,
    ApiKeysUpdateResponse,
    ResetDatabaseRequest,
    EmailConfigRequest,
    EmailConfigResponse,
)
from app.prompts import (
    DEFAULT_IMPROVE_PROMPT_ID,
    IMPROVE_PROMPT_OPTIONS,
    REQUIRED_OUTREACH_EMAIL_PLACEHOLDERS,
    validate_prompt_placeholders,
)
from app.prompts.enrichment import GENERATE_OUTREACH_EMAIL_PROMPT
from app.prompts.templates import COVER_LETTER_PROMPT, OUTREACH_MESSAGE_PROMPT
from app.config import (
    get_api_keys_from_config,
    save_api_keys_to_config,
    delete_api_key_from_config,
    clear_all_api_keys,
    load_config_file,
    save_config_file,
)
from app.config_cache import invalidate_config_cache
from app.database import db

router = APIRouter(prefix="/config", tags=["Configuration"])


def _get_config_path() -> Path:
    """Get path to config storage file."""
    return settings.config_path


def _load_config() -> dict:
    """Load config with decrypted API keys injected (so resolve_api_key works)."""
    return load_config_file()


def _save_config(config: dict) -> None:
    """Save non-secret config (keys stripped) and invalidate the shared cache."""
    save_config_file(config)
    invalidate_config_cache()


def _mask_api_key(key: str) -> str:
    """Mask API key for display."""
    if not key:
        return ""
    if len(key) <= 8:
        return "*" * len(key)
    return key[:4] + "*" * (len(key) - 8) + key[-4:]


def _get_prompt_options() -> list[PromptOption]:
    """Return available prompt options for resume tailoring."""
    return [PromptOption(**option) for option in IMPROVE_PROMPT_OPTIONS]


async def _log_llm_health_check(config: LLMConfig) -> None:
    """Run a best-effort health check and log outcome without affecting API responses."""
    try:
        health = await check_llm_health(config)
        if not health.get("healthy", False):
            logging.warning(
                "LLM config saved but health check failed",
                extra={"provider": config.provider, "model": config.model},
            )
    except Exception:
        logging.exception(
            "LLM config saved but health check raised exception",
            extra={"provider": config.provider, "model": config.model},
        )


@router.get("/llm-api-key", response_model=LLMConfigResponse)
async def get_llm_config_endpoint() -> LLMConfigResponse:
    """Get current LLM configuration (API key masked)."""
    stored = _load_config()

    provider = stored.get("provider", settings.llm_provider)
    reasoning_effort = stored.get("reasoning_effort", settings.reasoning_effort)
    return LLMConfigResponse(
        provider=provider,
        model=stored.get("model", settings.llm_model),
        api_key=_mask_api_key(resolve_api_key(stored, provider)),
        api_base=stored.get("api_base", settings.llm_api_base),
        reasoning_effort=reasoning_effort or None,
    )


@router.put("/llm-api-key", response_model=LLMConfigResponse)
async def update_llm_config(
    request: LLMConfigRequest,
    background_tasks: BackgroundTasks,
) -> LLMConfigResponse:
    """Update LLM configuration.

    Saves the configuration and returns it (API key masked).

    Note: We intentionally do NOT hard-fail the update based on a live health check.
    Users may configure proxies/aggregators or temporarily unavailable endpoints and
    still need to persist the configuration. Connectivity can be verified via
    `/config/llm-test` and the System Status panel.
    """
    stored = _load_config()

    # Update only provided fields
    if request.provider is not None:
        stored["provider"] = request.provider
    if request.model is not None:
        stored["model"] = request.model
    # NOTE: API keys are NOT written here anymore. They live in the encrypted
    # per-provider store (PUT /config/api-keys). Writing the legacy single
    # ``api_key`` slot here is what caused providers to overwrite each other and
    # shadow the per-provider map in resolve_api_key. request.api_key is ignored
    # for persistence (kept in the schema only for response masking/back-compat).
    # api_base: distinguish "omitted" (leave unchanged) from "present but
    # blank/null" (explicit clear). The frontend sends api_base: null/"" when
    # the Base URL field is cleared; treating that as "don't change" left a
    # stale override in config.json (issue #760). Normalize blank → None so an
    # empty string also never reaches LiteLLM as a bogus endpoint.
    if "api_base" in request.model_fields_set:
        cleaned = (request.api_base or "").strip()
        stored["api_base"] = cleaned or None
    if request.reasoning_effort is not None:
        # Persist empty string on clear so the gpt-5 auto-migration doesn't
        # re-fire on next get_llm_config() call.
        stored["reasoning_effort"] = request.reasoning_effort

    # Build normalized config for response and background health check
    resolved_provider = stored.get("provider", settings.llm_provider)
    raw_re = stored.get("reasoning_effort", settings.reasoning_effort)
    resolved_reasoning_effort = raw_re if raw_re else None
    test_config = LLMConfig(
        provider=resolved_provider,
        model=stored.get("model", settings.llm_model),
        api_key=resolve_api_key(stored, resolved_provider),
        api_base=stored.get("api_base", settings.llm_api_base),
        reasoning_effort=resolved_reasoning_effort,
    )

    # Save config regardless of health check outcome (see docstring).
    _save_config(stored)

    # Best-effort health check for server-side logs/diagnostics (do not block response).
    background_tasks.add_task(_log_llm_health_check, test_config)

    return LLMConfigResponse(
        provider=test_config.provider,
        model=test_config.model,
        api_key=_mask_api_key(test_config.api_key),
        api_base=test_config.api_base,
        reasoning_effort=test_config.reasoning_effort,
    )


@router.post("/llm-test")
async def test_llm_connection(request: LLMConfigRequest | None = None) -> dict:
    """Test LLM connection with provided or stored configuration.

    If request body is provided, tests with those values (for pre-save testing).
    Otherwise, tests with the currently saved configuration.
    """
    stored = _load_config()

    # Build config: use request values if provided, otherwise fall back to stored/default
    test_provider = (
        request.provider
        if request and request.provider
        else stored.get("provider", settings.llm_provider)
    )
    config = LLMConfig(
        provider=test_provider,
        model=(
            request.model
            if request and request.model
            else stored.get("model", settings.llm_model)
        ),
        api_key=(
            request.api_key
            if request and request.api_key
            else resolve_api_key(stored, test_provider)
        ),
        api_base=(
            request.api_base
            if request and request.api_base is not None
            else stored.get("api_base", settings.llm_api_base)
        ),
        reasoning_effort=(
            (request.reasoning_effort or None)
            if request and request.reasoning_effort is not None
            else (stored.get("reasoning_effort") or settings.reasoning_effort) or None
        ),
    )

    test_prompt = "Hi"
    return await check_llm_health(config, include_details=True, test_prompt=test_prompt)


# ── Provider models registry ──────────────────────────────────────────

_PROVIDER_MODELS: dict[str, list[str]] = {
    "openai": [
        "gpt-5-nano-2025-08-07",
        "gpt-5-mini-2025-08-07",
        "gpt-5-2025-08-07",
        "gpt-4o-2024-11-20",
        "gpt-4o-mini-2024-07-18",
        "gpt-4-turbo-2024-04-09",
        "o3-mini-2025-01-31",
        "o3-2025-04-16",
        "o4-mini-2025-04-16",
    ],
    "openai_compatible": [],
    "azure_foundry": [
        "gpt-4o-2024-11-20",
        "gpt-4o-mini-2024-07-18",
        "gpt-4-turbo-2024-04-09",
        "mistral-large-latest",
        "mistral-small-latest",
        "Phi-4",
        "DeepSeek-R1",
    ],
    "anthropic": [
        "claude-sonnet-4-20250514",
        "claude-haiku-4-5-20251001",
        "claude-3-5-sonnet-20241022",
        "claude-3-5-haiku-20241022",
        "claude-3-opus-20240229",
    ],
    "openrouter": [
        "deepseek/deepseek-chat",
        "deepseek/deepseek-r1",
        "anthropic/claude-sonnet-4",
        "anthropic/claude-haiku-4-5",
        "openai/gpt-4o",
        "openai/gpt-4o-mini",
        "google/gemini-2.5-flash",
        "google/gemini-2.5-pro",
        "meta-llama/llama-3.3-70b-instruct",
        "qwen/qwen-2.5-72b-instruct",
    ],
    "gemini": [
        "gemini-3.8-flash",
        "gemini-3.7-flash",
        "gemini-3.6-flash",
        "gemini-3.5-flash",
        "gemini-3.5-flash-lite",
        "gemini-3.1-flash-lite",
        "gemini-3.1-pro-preview",
        "gemini-3-flash-preview",
        "gemini-2.5-flash",
        "gemini-2.5-pro",
        "gemini-2.0-flash",
        "gemini-2.0-flash-lite",
        "gemini-1.5-pro",
        "gemini-1.5-flash",
    ],
    "deepseek": [
        "deepseek-chat",
        "deepseek-reasoner",
    ],
    "groq": [
        "llama-3.3-70b-versatile",
        "llama-3.1-8b-instant",
        "llama-3.1-70b-versatile",
        "llama-3.2-90b-text-preview",
        "gemma2-9b-it",
        "mixtral-8x7b-32768",
        "qwen-qwq-32b",
    ],
    "mistral": [
        "mistral-small-latest",
        "mistral-medium-latest",
        "mistral-large-latest",
        "ministral-8b-latest",
        "open-mistral-nemo",
        "magistral-small-latest",
    ],
    "cerebras": [
        "llama-3.3-70b",
        "llama3.1-8b",
        "gpt-oss-120b",
        "qwen-3-32b",
    ],
    "together": [
        "meta-llama/Llama-3.3-70B-Instruct-Turbo",
        "Qwen/Qwen2.5-7B-Instruct-Turbo",
        "deepseek-ai/DeepSeek-V3",
        "moonshotai/Kimi-K2-Instruct",
        "openai/gpt-oss-120b",
    ],
    "cohere": [
        "command-a-03-2025",
        "command-r-plus-08-2024",
        "command-r-08-2024",
        "command-r7b-12-2024",
    ],
    "github": [
        "openai/gpt-4o-mini",
        "openai/gpt-4o",
        "openai/gpt-4.1-mini",
        "openai/gpt-4.1",
        "meta/Llama-3.3-70B-Instruct",
        "mistral-ai/Mistral-Large-2411",
        "deepseek/DeepSeek-R1",
    ],
    "huggingface": [
        "meta-llama/Llama-3.3-70B-Instruct",
        "meta-llama/Llama-3.1-8B-Instruct",
        "meta-llama/Llama-3.2-3B-Instruct",
        "Qwen/Qwen2.5-72B-Instruct",
        "Qwen/Qwen2.5-32B-Instruct",
        "Qwen/Qwen2.5-14B-Instruct",
        "Qwen/Qwen2.5-7B-Instruct",
        "Qwen/QwQ-32B",
        "microsoft/Phi-4",
        "microsoft/Phi-3.5-mini-instruct",
        "mistralai/Mistral-7B-Instruct-v0.3",
        "mistralai/Mistral-7B-v0.3",
        "HuggingFaceH4/zephyr-7b-beta",
        "allenai/OLMo-2-7B-free",
        "allenai/Llama-3.1-Tulu-3-8B",
        "deepseek-ai/DeepSeek-R1",
        "google/gemma-2-27b-it",
        "CohereForAI/c4ai-command-r-plus",
    ],
    "ollama": [
        "gemma3:4b",
        "gemma3:12b",
        "gemma3:27b",
        "llama3.3:8b",
        "llama3.3:70b",
        "llama3.2:3b",
        "llama3.1:8b",
        "llama3.1:70b",
        "qwen3:8b",
        "qwen3:32b",
        "mistral:7b",
        "deepseek-r1:8b",
        "deepseek-r1:32b",
        "phi4:14b",
        "codellama:13b",
    ],
}

# Models that are ungated and free-to-use (open license, no access request) so
# the Settings page can surface them as such. Providers/models not listed are
# either gated or unverified — never assume free.
_PROVIDER_FREE_MODELS: dict[str, frozenset[str]] = {
    "huggingface": frozenset(
        {
            "Qwen/Qwen2.5-72B-Instruct",
            "Qwen/Qwen2.5-32B-Instruct",
            "Qwen/Qwen2.5-14B-Instruct",
            "Qwen/Qwen2.5-7B-Instruct",
            "Qwen/QwQ-32B",
            "microsoft/Phi-4",
            "microsoft/Phi-3.5-mini-instruct",
            "mistralai/Mistral-7B-Instruct-v0.3",
            "mistralai/Mistral-7B-v0.3",
            "HuggingFaceH4/zephyr-7b-beta",
            "allenai/OLMo-2-7B-free",
            "allenai/Llama-3.1-Tulu-3-8B",
            "deepseek-ai/DeepSeek-R1",
        }
    ),
}


@router.get("/models/{provider}")
async def get_provider_models(provider: str) -> dict:
    """Return available models for a given LLM provider.

    ``free_models`` lists the models in ``models`` that are ungated and
    free-to-use on the provider (open license, no access request).
    """
    models = _PROVIDER_MODELS.get(provider, [])
    free_models = sorted(_PROVIDER_FREE_MODELS.get(provider, frozenset()))
    return {"provider": provider, "models": models, "free_models": free_models}


@router.get("/features", response_model=FeatureConfigResponse)
async def get_feature_config() -> FeatureConfigResponse:
    """Get current feature configuration."""
    stored = _load_config()

    return FeatureConfigResponse(
        enable_cover_letter=stored.get("enable_cover_letter", False),
        enable_outreach_message=stored.get("enable_outreach_message", False),
        enable_interview_prep=stored.get("enable_interview_prep", False),
    )


@router.put("/features", response_model=FeatureConfigResponse)
async def update_feature_config(request: FeatureConfigRequest) -> FeatureConfigResponse:
    """Update feature configuration."""
    stored = _load_config()

    # Update only provided fields
    if request.enable_cover_letter is not None:
        stored["enable_cover_letter"] = request.enable_cover_letter
    if request.enable_outreach_message is not None:
        stored["enable_outreach_message"] = request.enable_outreach_message
    if request.enable_interview_prep is not None:
        stored["enable_interview_prep"] = request.enable_interview_prep

    # Save config
    _save_config(stored)

    return FeatureConfigResponse(
        enable_cover_letter=stored.get("enable_cover_letter", False),
        enable_outreach_message=stored.get("enable_outreach_message", False),
        enable_interview_prep=stored.get("enable_interview_prep", False),
    )


# Supported languages for i18n
SUPPORTED_LANGUAGES = ["en", "es", "zh", "ja", "pt", "fr", "ko"]


@router.get("/language", response_model=LanguageConfigResponse)
async def get_language_config() -> LanguageConfigResponse:
    """Get current language configuration."""
    stored = _load_config()

    # Support legacy single 'language' field migration
    legacy_language = stored.get("language", "en")

    return LanguageConfigResponse(
        ui_language=stored.get("ui_language", legacy_language),
        content_language=stored.get("content_language", legacy_language),
        supported_languages=SUPPORTED_LANGUAGES,
    )


@router.put("/language", response_model=LanguageConfigResponse)
async def update_language_config(
    request: LanguageConfigRequest,
) -> LanguageConfigResponse:
    """Update language configuration."""
    stored = _load_config()

    # Validate and update UI language
    if request.ui_language is not None:
        if request.ui_language not in SUPPORTED_LANGUAGES:
            raise HTTPException(
                status_code=400,
                detail=f"Unsupported UI language: {request.ui_language}. Supported: {SUPPORTED_LANGUAGES}",
            )
        stored["ui_language"] = request.ui_language

    # Validate and update content language
    if request.content_language is not None:
        if request.content_language not in SUPPORTED_LANGUAGES:
            raise HTTPException(
                status_code=400,
                detail=f"Unsupported content language: {request.content_language}. Supported: {SUPPORTED_LANGUAGES}",
            )
        stored["content_language"] = request.content_language

    # Save config
    _save_config(stored)

    # Support legacy single 'language' field migration
    legacy_language = stored.get("language", "en")

    return LanguageConfigResponse(
        ui_language=stored.get("ui_language", legacy_language),
        content_language=stored.get("content_language", legacy_language),
        supported_languages=SUPPORTED_LANGUAGES,
    )


@router.get("/prompts", response_model=PromptConfigResponse)
async def get_prompt_config() -> PromptConfigResponse:
    """Get current prompt configuration for resume tailoring."""
    stored = _load_config()
    options = _get_prompt_options()
    option_ids = {option.id for option in options}
    default_prompt_id = stored.get("default_prompt_id", DEFAULT_IMPROVE_PROMPT_ID)
    if default_prompt_id not in option_ids:
        default_prompt_id = DEFAULT_IMPROVE_PROMPT_ID

    return PromptConfigResponse(
        default_prompt_id=default_prompt_id,
        prompt_options=options,
    )


@router.put("/prompts", response_model=PromptConfigResponse)
async def update_prompt_config(
    request: PromptConfigRequest,
) -> PromptConfigResponse:
    """Update prompt configuration for resume tailoring."""
    stored = _load_config()
    options = _get_prompt_options()
    option_ids = {option.id for option in options}

    if request.default_prompt_id is not None:
        if request.default_prompt_id not in option_ids:
            raise HTTPException(
                status_code=400,
                detail=(
                    "Unsupported prompt id: "
                    f"{request.default_prompt_id}. Supported: {sorted(option_ids)}"
                ),
            )
        stored["default_prompt_id"] = request.default_prompt_id

    _save_config(stored)

    default_prompt_id = stored.get("default_prompt_id", DEFAULT_IMPROVE_PROMPT_ID)
    if default_prompt_id not in option_ids:
        default_prompt_id = DEFAULT_IMPROVE_PROMPT_ID

    return PromptConfigResponse(
        default_prompt_id=default_prompt_id,
        prompt_options=options,
    )


@router.get("/feature-prompts", response_model=FeaturePromptsResponse)
async def get_feature_prompts() -> FeaturePromptsResponse:
    """Get custom feature prompts (cover letter, outreach message, outreach email).

    Empty strings mean "use default". The ``*_default`` fields expose the
    built-in prompts so the UI can show them as placeholder text without
    duplicating the content client-side.
    """
    stored = _load_config()
    return FeaturePromptsResponse(
        cover_letter_prompt=stored.get("cover_letter_prompt", "") or "",
        outreach_message_prompt=stored.get("outreach_message_prompt", "") or "",
        outreach_email_prompt=stored.get("outreach_email_prompt", "") or "",
        cover_letter_default=COVER_LETTER_PROMPT,
        outreach_message_default=OUTREACH_MESSAGE_PROMPT,
        outreach_email_default=GENERATE_OUTREACH_EMAIL_PROMPT,
    )


@router.put("/feature-prompts", response_model=FeaturePromptsResponse)
async def update_feature_prompts(
    request: FeaturePromptsRequest,
) -> FeaturePromptsResponse:
    """Update custom feature prompts.

    Non-empty cover-letter / outreach-message prompts are validated for the
    three required placeholders (``{job_description}``, ``{resume_data}``,
    ``{output_language}``); the composer outreach-email prompt is validated
    for ``{output_language}``, ``{company_name}``, ``{sender_info}``,
    ``{purpose}``. Missing placeholders return a 422 with a structured
    detail so the UI can list exactly which ones are absent. Empty strings
    clear the override — persisted as ``""`` so runtime resolution falls
    back to the built-in default.
    """
    stored = _load_config()

    if request.cover_letter_prompt is not None:
        prompt = request.cover_letter_prompt.strip()
        if prompt:
            missing = validate_prompt_placeholders(prompt)
            if missing:
                raise HTTPException(
                    status_code=422,
                    detail={
                        "code": "missing_placeholders",
                        "field": "cover_letter_prompt",
                        "missing": missing,
                    },
                )
        stored["cover_letter_prompt"] = prompt

    if request.outreach_message_prompt is not None:
        prompt = request.outreach_message_prompt.strip()
        if prompt:
            missing = validate_prompt_placeholders(prompt)
            if missing:
                raise HTTPException(
                    status_code=422,
                    detail={
                        "code": "missing_placeholders",
                        "field": "outreach_message_prompt",
                        "missing": missing,
                    },
                )
        stored["outreach_message_prompt"] = prompt

    if request.outreach_email_prompt is not None:
        prompt = request.outreach_email_prompt.strip()
        if prompt:
            missing = validate_prompt_placeholders(
                prompt, REQUIRED_OUTREACH_EMAIL_PLACEHOLDERS
            )
            if missing:
                raise HTTPException(
                    status_code=422,
                    detail={
                        "code": "missing_placeholders",
                        "field": "outreach_email_prompt",
                        "missing": missing,
                    },
                )
        stored["outreach_email_prompt"] = prompt

    _save_config(stored)

    return FeaturePromptsResponse(
        cover_letter_prompt=stored.get("cover_letter_prompt", "") or "",
        outreach_message_prompt=stored.get("outreach_message_prompt", "") or "",
        outreach_email_prompt=stored.get("outreach_email_prompt", "") or "",
        cover_letter_default=COVER_LETTER_PROMPT,
        outreach_message_default=OUTREACH_MESSAGE_PROMPT,
        outreach_email_default=GENERATE_OUTREACH_EMAIL_PROMPT,
    )


# Supported API key providers (key-store names). ``openai_compatible`` and
# ``ollama`` are included so secured local servers can store a key; they keep
# their env-fallback skip in resolve_api_key.
SUPPORTED_PROVIDERS = [
    "openai",
    "azure_foundry",
    "anthropic",
    "google",
    "openrouter",
    "deepseek",
    "groq",
    "huggingface",
    "mistral",
    "cerebras",
    "together",
    "cohere",
    "github",
    "openai_compatible",
    "ollama",
]


def _mask_key_short(key: str | None) -> str | None:
    """Mask API key showing only last 4 characters."""
    if not key:
        return None
    if len(key) <= 4:
        return "*" * len(key)
    return "..." + key[-4:]


@router.get("/api-keys", response_model=ApiKeyStatusResponse)
async def get_api_keys_status() -> ApiKeyStatusResponse:
    """Get status of all configured API keys (masked).

    Returns the configuration status for each supported provider.
    API keys are masked to show only the last 4 characters.
    """
    stored_keys = get_api_keys_from_config()

    providers = []
    for provider in SUPPORTED_PROVIDERS:
        key = stored_keys.get(provider)
        providers.append(
            ApiKeyProviderStatus(
                provider=provider,
                configured=bool(key),
                masked_key=_mask_key_short(key),
            )
        )

    return ApiKeyStatusResponse(providers=providers)


@router.post("/api-keys", response_model=ApiKeysUpdateResponse)
async def update_api_keys(request: ApiKeysUpdateRequest) -> ApiKeysUpdateResponse:
    """Update API keys for one or more providers.

    Only updates the providers that are explicitly set in the request.
    Empty strings will clear the key for that provider.
    """
    stored_keys = get_api_keys_from_config()
    updated = []

    # Update each provider if provided in request
    if request.openai is not None:
        if request.openai:
            stored_keys["openai"] = request.openai
        elif "openai" in stored_keys:
            del stored_keys["openai"]
        updated.append("openai")

    if request.azure_foundry is not None:
        if request.azure_foundry:
            stored_keys["azure_foundry"] = request.azure_foundry
        elif "azure_foundry" in stored_keys:
            del stored_keys["azure_foundry"]
        updated.append("azure_foundry")

    if request.anthropic is not None:
        if request.anthropic:
            stored_keys["anthropic"] = request.anthropic
        elif "anthropic" in stored_keys:
            del stored_keys["anthropic"]
        updated.append("anthropic")

    if request.google is not None:
        if request.google:
            stored_keys["google"] = request.google
        elif "google" in stored_keys:
            del stored_keys["google"]
        updated.append("google")

    if request.openrouter is not None:
        if request.openrouter:
            stored_keys["openrouter"] = request.openrouter
        elif "openrouter" in stored_keys:
            del stored_keys["openrouter"]
        updated.append("openrouter")

    if request.deepseek is not None:
        if request.deepseek:
            stored_keys["deepseek"] = request.deepseek
        elif "deepseek" in stored_keys:
            del stored_keys["deepseek"]
        updated.append("deepseek")

    if request.groq is not None:
        if request.groq:
            stored_keys["groq"] = request.groq
        elif "groq" in stored_keys:
            del stored_keys["groq"]
        updated.append("groq")

    if request.huggingface is not None:
        if request.huggingface:
            stored_keys["huggingface"] = request.huggingface
        elif "huggingface" in stored_keys:
            del stored_keys["huggingface"]
        updated.append("huggingface")

    if request.mistral is not None:
        if request.mistral:
            stored_keys["mistral"] = request.mistral
        elif "mistral" in stored_keys:
            del stored_keys["mistral"]
        updated.append("mistral")

    if request.cerebras is not None:
        if request.cerebras:
            stored_keys["cerebras"] = request.cerebras
        elif "cerebras" in stored_keys:
            del stored_keys["cerebras"]
        updated.append("cerebras")

    if request.together is not None:
        if request.together:
            stored_keys["together"] = request.together
        elif "together" in stored_keys:
            del stored_keys["together"]
        updated.append("together")

    if request.cohere is not None:
        if request.cohere:
            stored_keys["cohere"] = request.cohere
        elif "cohere" in stored_keys:
            del stored_keys["cohere"]
        updated.append("cohere")

    if request.github is not None:
        if request.github:
            stored_keys["github"] = request.github
        elif "github" in stored_keys:
            del stored_keys["github"]
        updated.append("github")

    if request.openai_compatible is not None:
        if request.openai_compatible:
            stored_keys["openai_compatible"] = request.openai_compatible
        elif "openai_compatible" in stored_keys:
            del stored_keys["openai_compatible"]
        updated.append("openai_compatible")

    if request.ollama is not None:
        if request.ollama:
            stored_keys["ollama"] = request.ollama
        elif "ollama" in stored_keys:
            del stored_keys["ollama"]
        updated.append("ollama")

    save_api_keys_to_config(stored_keys)
    invalidate_config_cache()

    return ApiKeysUpdateResponse(
        message=f"Updated {len(updated)} API key(s)",
        updated_providers=updated,
    )


@router.delete("/api-keys")
async def delete_all_api_keys(confirm: str | None = None) -> dict:
    """Clear all configured API keys.

    This is a destructive operation. Requires confirmation token.

    Args:
        confirm: Must be "CLEAR_ALL_KEYS" to execute

    Returns:
        Success message

    Note:
        This is a local-only endpoint for single-user deployments.
        In production/multi-user scenarios, add proper authentication.
    """
    if confirm != "CLEAR_ALL_KEYS":
        raise HTTPException(
            status_code=400,
            detail="Confirmation required. Pass confirm=CLEAR_ALL_KEYS query parameter.",
        )
    clear_all_api_keys()
    invalidate_config_cache()
    return {"message": "All API keys have been cleared"}


@router.delete("/api-keys/{provider}")
async def delete_api_key(provider: str) -> dict:
    """Delete API key for a specific provider.

    Args:
        provider: The provider name (openai, anthropic, google, openrouter, deepseek)

    Returns:
        Success message
    """
    if provider not in SUPPORTED_PROVIDERS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported provider: {provider}. Supported: {SUPPORTED_PROVIDERS}",
        )

    delete_api_key_from_config(provider)
    invalidate_config_cache()

    return {"message": f"API key for {provider} has been removed"}


@router.post("/reset")
async def reset_database_endpoint(request: ResetDatabaseRequest) -> dict:
    """Reset the database and clear all data.

    WARNING: This action is irreversible. It will:
    1. Truncate all database tables (resumes, jobs, improvements)
    2. Delete all uploaded files

    Requires confirmation token for safety.

    Args:
        request: Request body containing confirmation token

    Returns:
        Success message

    Note:
        This is a local-only endpoint for single-user deployments.
        In production/multi-user scenarios, add proper authentication.
    """
    if request.confirm != "RESET_ALL_DATA":
        raise HTTPException(
            status_code=400,
            detail="Confirmation required. Pass confirm=RESET_ALL_DATA in request body.",
        )
    await db.reset_database()
    return {"message": "Database and all data have been reset successfully"}


# ============================================
# SMTP Email Sender Settings
# ============================================


def _email_config_response(
    stored: dict, email_signature: str = ""
) -> EmailConfigResponse:
    """Build the EmailConfigResponse from config + encrypted key store."""
    keys = get_api_keys_from_config()
    return EmailConfigResponse(
        smtp_host=str(stored.get("smtp_host", "") or ""),
        smtp_port=int(stored.get("smtp_port", 587) or 587),
        sender_email=str(stored.get("sender_email", "") or ""),
        sender_name=str(stored.get("sender_name", "") or ""),
        use_tls=bool(stored.get("use_tls", True)),
        has_password=bool(keys.get("smtp")),
        email_signature=email_signature,
    )


async def _load_profile_signature() -> str:
    """Read the HTML signature from the career profile (source of truth)."""
    from app.database import db
    from app.services.html_signature import has_signature, sanitize_signature_html

    try:
        profile = await db.get_career_profile()
    except Exception:  # noqa: BLE001 — signature is optional decoration
        return ""
    raw = (profile or {}).get("email_signature") or ""
    if not has_signature(raw):
        return ""
    return sanitize_signature_html(raw)


async def _save_profile_signature(value: str) -> None:
    """Persist the HTML signature onto the career profile."""
    from app.database import db
    from app.services.html_signature import sanitize_signature_html

    cleaned = sanitize_signature_html(value)
    await db.update_career_profile({"email_signature": cleaned or None})


@router.get("/email", response_model=EmailConfigResponse)
async def get_email_config() -> EmailConfigResponse:
    """Get the current SMTP email sender settings (password is masked)."""
    signature = await _load_profile_signature()
    return _email_config_response(_load_config(), signature)


@router.put("/email", response_model=EmailConfigResponse)
async def update_email_config(request: EmailConfigRequest) -> EmailConfigResponse:
    """Update SMTP email sender settings.

    The app password is stored encrypted in the api_keys store under the
    ``smtp`` provider. ``None`` = unchanged, empty string = clear, value = set.

    ``email_signature`` mirrors the career profile (source of truth). ``None``
    = leave signature unchanged; empty string = clear; value = sanitize+save.
    """
    stored = _load_config()

    if request.smtp_host is not None:
        stored["smtp_host"] = request.smtp_host.strip()
    if request.smtp_port is not None:
        stored["smtp_port"] = request.smtp_port
    if request.sender_email is not None:
        stored["sender_email"] = request.sender_email.strip()
    if request.sender_name is not None:
        stored["sender_name"] = request.sender_name.strip()
    if request.use_tls is not None:
        stored["use_tls"] = request.use_tls

    if request.password is not None:
        keys = get_api_keys_from_config()
        trimmed = request.password.strip()
        if trimmed:
            keys["smtp"] = trimmed
        elif "smtp" in keys:
            del keys["smtp"]
        save_api_keys_to_config(keys)

    if request.email_signature is not None:
        await _save_profile_signature(request.email_signature)

    _save_config(stored)
    signature = await _load_profile_signature()
    return _email_config_response(stored, signature)
