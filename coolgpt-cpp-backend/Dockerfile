FROM debian:bookworm-slim AS builder
RUN apt-get update && apt-get install -y --no-install-recommends g++ libboost-system-dev nlohmann-json3-dev && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY main.cpp ./main.cpp
RUN g++ -std=c++20 -O2 -pthread main.cpp -lboost_system -o server

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends libboost-system1.74.0 && rm -rf /var/lib/apt/lists/* && useradd --system --uid 10001 appuser
WORKDIR /app
COPY --from=builder /app/server /app/server
USER appuser
ENV PORT=8080
EXPOSE 8080
CMD ["/app/server"]
