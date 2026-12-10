"""Deterministic fit engine domain package.

Architectural rule: modules in this package MUST NOT import web frameworks
(FastAPI, Starlette), database ORMs (SQLAlchemy), or LLM/HTTP client libraries.
Fit sizing rules are added in Phase 1.
"""
