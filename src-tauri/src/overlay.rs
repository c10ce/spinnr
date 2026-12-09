//! Local overlay server for OBS browser sources.
//!
//! - `GET /overlay` serves the overlay page (in dev builds it redirects to Vite).
//! - `GET /ws` is a WebSocket. Every message the app publishes is broadcast to
//!   every connected overlay. Messages published with a key are "sticky": the
//!   latest one per key is replayed to overlays that connect later, so a
//!   browser source that reloads picks up the current wheel immediately.
//!
//! The server binds to 127.0.0.1 only and does not accept commands from
//! clients (inbound messages are ignored).

use std::sync::{Arc, Mutex};

use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        State,
    },
    http::{header, StatusCode, Uri},
    response::{IntoResponse, Redirect, Response},
    routing::get,
    Router,
};
use tauri::AppHandle;
use tokio::sync::broadcast;

pub const PORT: u16 = 4777;

#[derive(Clone)]
pub struct Hub {
    tx: broadcast::Sender<String>,
    sticky: Arc<Mutex<Vec<(String, String)>>>,
}

impl Hub {
    pub fn new() -> Self {
        let (tx, _) = broadcast::channel(256);
        Self { tx, sticky: Arc::default() }
    }

    pub fn publish(&self, key: Option<String>, message: String) {
        if let Some(key) = key {
            let mut sticky = self.sticky.lock().unwrap();
            match sticky.iter_mut().find(|(k, _)| *k == key) {
                Some(entry) => entry.1 = message.clone(),
                None => sticky.push((key, message.clone())),
            }
        }
        // No receivers is fine: nobody is watching yet.
        let _ = self.tx.send(message);
    }
}

/// Startup error (e.g. port already in use), shown in the app's settings.
#[derive(Clone, Default)]
pub struct Status(pub Arc<Mutex<Option<String>>>);

#[derive(Clone)]
struct Ctx {
    hub: Hub,
    app: AppHandle,
}

pub async fn serve(app: AppHandle, hub: Hub) -> Result<(), String> {
    let router = Router::new()
        .route("/", get(|| async { Redirect::temporary("/overlay") }))
        .route("/overlay", get(overlay_page))
        .route("/ws", get(ws_upgrade))
        .fallback(get(static_asset))
        .with_state(Ctx { hub, app });

    let listener = tokio::net::TcpListener::bind(("127.0.0.1", PORT))
        .await
        .map_err(|e| format!("Could not open port {PORT}: {e}"))?;
    axum::serve(listener, router).await.map_err(|e| e.to_string())
}

async fn overlay_page(State(ctx): State<Ctx>, uri: Uri) -> Response {
    if cfg!(debug_assertions) {
        // In `tauri dev` the front end is served by Vite, not embedded.
        let query = uri.query().map(|q| format!("&{q}")).unwrap_or_default();
        return Redirect::temporary(&format!("http://localhost:1420/overlay.html?ws={PORT}{query}"))
            .into_response();
    }
    serve_asset(&ctx.app, "overlay.html")
}

async fn static_asset(State(ctx): State<Ctx>, uri: Uri) -> Response {
    serve_asset(&ctx.app, uri.path().trim_start_matches('/'))
}

/// Serves files from the front end embedded in the binary.
fn serve_asset(app: &AppHandle, path: &str) -> Response {
    match app.asset_resolver().get(path.to_string()) {
        Some(asset) => (
            [
                (header::CONTENT_TYPE, asset.mime_type().to_string()),
                (header::CACHE_CONTROL, "no-cache".to_string()),
            ],
            asset.bytes().to_vec(),
        )
            .into_response(),
        None => StatusCode::NOT_FOUND.into_response(),
    }
}

async fn ws_upgrade(ws: WebSocketUpgrade, State(ctx): State<Ctx>) -> Response {
    ws.max_message_size(64 << 20)
        .on_upgrade(move |socket| client(socket, ctx.hub))
}

async fn client(mut socket: WebSocket, hub: Hub) {
    // Subscribe before reading the sticky messages so nothing is missed in between.
    let mut rx = hub.tx.subscribe();
    let sticky: Vec<String> = hub.sticky.lock().unwrap().iter().map(|(_, m)| m.clone()).collect();
    for message in sticky {
        if socket.send(Message::Text(message.into())).await.is_err() {
            return;
        }
    }
    loop {
        tokio::select! {
            out = rx.recv() => match out {
                Ok(message) => {
                    if socket.send(Message::Text(message.into())).await.is_err() {
                        break;
                    }
                }
                Err(broadcast::error::RecvError::Lagged(_)) => continue,
                Err(broadcast::error::RecvError::Closed) => break,
            },
            incoming = socket.recv() => match incoming {
                Some(Ok(Message::Close(_))) | Some(Err(_)) | None => break,
                _ => {}
            },
        }
    }
}
