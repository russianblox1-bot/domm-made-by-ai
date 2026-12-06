# COOLGPT Polyglot Worker

A separate, low-footprint Go HTTP coordinator for background language tasks.

## Endpoints
- GET /health
- POST /v1/process with JSON: {"text":"..."}

## Language plan
Go coordinates jobs. Java, C#, JavaScript, TypeScript, Kotlin, Swift, Zig, Lua and Elixir are reserved for isolated adapters as their toolchains are added and validated. This initial container intentionally does not claim those compilers/runtimes are installed yet.

Groq remains the model/inference provider. This service is not a second AI model.
