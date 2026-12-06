use axum::{extract::DefaultBodyLimit, http::StatusCode, routing::{get, post}, Json, Router};
use serde::{Deserialize, Serialize};
use std::net::SocketAddr;
use tower_http::limit::RequestBodyLimitLayer;

#[derive(Deserialize)]
struct ProcessRequest {
    text: String,
    #[serde(default = "default_max_chars")]
    max_chars: usize,
}
fn default_max_chars() -> usize { 1800 }

#[derive(Serialize)]
struct ProcessResponse {
    text: String,
    characters: usize,
    words: usize,
    chunks: Vec<String>,
}

async fn health() -> &'static str { "ok" }

async fn process(Json(req): Json<ProcessRequest>) -> Result<Json<ProcessResponse>, (StatusCode, String)> {
    if req.text.trim().is_empty() {
        return Err((StatusCode::BAD_REQUEST, "text must not be empty".into()));
    }
    let limit = req.max_chars.clamp(100, 4000);
    let normalized = req.text.split_whitespace().collect::<Vec<_>>().join(" ");
    let words = normalized.split_whitespace().count();
    let characters = normalized.chars().count();
    let mut chunks = Vec::new();
    let mut current = String::new();
    for word in normalized.split_whitespace() {
        let extra = if current.is_empty() { word.len() } else { word.len() + 1 };
        if !current.is_empty() && current.len() + extra > limit {
            chunks.push(std::mem::take(&mut current));
        }
        if !current.is_empty() { current.push(' '); }
        current.push_str(word);
    }
    if !current.is_empty() { chunks.push(current); }
    Ok(Json(ProcessResponse { text: normalized, characters, words, chunks }))
}

#[tokio::main]
async fn main() {
    let app = Router::new()
        .route("/health", get(health))
        .route("/v1/process", post(process))
        .layer(DefaultBodyLimit::max(100 * 1024))
        .layer(RequestBodyLimitLayer::new(100 * 1024));
    let port = std::env::var("PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(8080);
    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    let listener = tokio::net::TcpListener::bind(addr).await.expect("bind failed");
    println!("COOLGPT Rust backend listening on {addr}");
    axum::serve(listener, app).await.expect("server failed");
}
