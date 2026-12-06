# Backend Core Infrastructure (`app/core/`)

Shared application infrastructure consumed across all domain modules:

- `config/`: Typed Pydantic Settings loading environment variables and runtime profiles.
- `security/`: Argon2 password hashing, JWT access/refresh token services, RBAC policy enforcement, and tenant context dependencies.
- `database/`: SQLAlchemy 2.0 async engine, session factory, base ORM mixins, and transaction-scoped RLS context helpers.
- `logging/`: Structured JSON logging and correlation/request ID context propagation.
- `exceptions/`: Canonical domain exceptions and standardized FastAPI exception handlers.

> **Phase 1 Status:** Empty infrastructure subdirectories prepared for Phase 2 implementation.
