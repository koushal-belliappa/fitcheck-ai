from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.schemas.common import ErrorResponse


class AppError(Exception):
    """Domain or application error serialized with {code, message, hint} or v1 {error: ...}."""

    def __init__(
        self,
        code: str,
        message: str,
        hint: str = "",
        status_code: int = 400,
        field: str | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.hint = hint
        self.status_code = status_code
        self.field = field


def _is_v1_request(request: Request) -> bool:
    return request.url.path.startswith("/api/v1")


def _v1_error_response(
    status_code: int, code: str, message: str, field: str | None = None
) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={"error": {"code": code, "message": message, "field": field}},
    )


def _error_response(status_code: int, code: str, message: str, hint: str) -> JSONResponse:
    payload = ErrorResponse(code=code, message=message, hint=hint)
    return JSONResponse(status_code=status_code, content=payload.model_dump())


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def handle_app_error(request: Request, exc: AppError) -> JSONResponse:
        if _is_v1_request(request):
            return _v1_error_response(exc.status_code, exc.code, exc.message, exc.field)
        return _error_response(exc.status_code, exc.code, exc.message, exc.hint)

    @app.exception_handler(HTTPException)
    async def handle_http_exception(request: Request, exc: HTTPException) -> JSONResponse:
        detail = exc.detail if isinstance(exc.detail, str) else "Request could not be completed."
        if _is_v1_request(request):
            return _v1_error_response(exc.status_code, f"HTTP_{exc.status_code}", detail, None)
        return _error_response(
            exc.status_code,
            f"HTTP_{exc.status_code}",
            detail,
            "Check your request parameters and try again.",
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        first_err = exc.errors()[0] if exc.errors() else None
        loc_parts = [str(part) for part in first_err["loc"] if part != "body"] if first_err else []
        field_name = ".".join(loc_parts) if loc_parts else None
        detail = first_err["msg"] if first_err else "Invalid request payload."
        if _is_v1_request(request):
            return _v1_error_response(
                422,
                "VALIDATION_ERROR",
                f"Invalid input{f' for {field_name}' if field_name else ''}: {detail}",
                field_name,
            )
        location = ".".join(str(part) for part in first_err["loc"]) if first_err else "request"
        return _error_response(
            422,
            "VALIDATION_ERROR",
            f"Invalid input at {location}: {detail}",
            "Review the highlighted fields and submit again.",
        )
