from pydantic import BaseModel


class ErrorResponse(BaseModel):
    code: str
    message: str
    hint: str = ""


class HealthResponse(BaseModel):
    status: str
    app_name: str
    phase: str
    providers: dict[str, str]
