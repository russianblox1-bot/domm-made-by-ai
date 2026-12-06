# COOLGPT Rust Backend

A small HTTP preprocessing service for COOLGPT. Groq remains responsible for AI responses; this service handles deterministic text normalization, word/character counts, and chunking.

## Endpoints

- `GET /health` — health check.
- `POST /v1/process` — accepts JSON: `{"text":"hello world","max_chars":1800}`.

The response includes normalized text, character and word counts, and chunks.

## Deploy on Railway

Create a separate Railway service from this repository's `coolgpt-rust-backend` root directory. Railway should detect the Dockerfile. Set a healthcheck path of `/health`.

No Discord token or Groq API key is needed in this service. Keep those secrets in the existing COOLGPT bot service only.
