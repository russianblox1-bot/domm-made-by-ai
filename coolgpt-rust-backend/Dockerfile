FROM rust:1.87-bookworm AS builder
WORKDIR /app
COPY Cargo.toml ./
COPY src ./src
RUN cargo build --release

FROM debian:bookworm-slim
RUN useradd --system --uid 10001 appuser
WORKDIR /app
COPY --from=builder /app/target/release/coolgpt-rust-backend /app/server
USER appuser
ENV PORT=8080
EXPOSE 8080
CMD ["/app/server"]
