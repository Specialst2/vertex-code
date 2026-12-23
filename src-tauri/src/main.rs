//! One private request per child. Only the server adapter owns this pipe.
mod engines;
mod images;
mod process {
    pub type Result<T> = std::result::Result<T, String>;
}

use serde_json::json;
use std::io::Read;

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let mut bytes = Vec::new();
    let mut studio = engines::roblox::Studio::default();
    let result = if std::io::stdin()
        .take(4 * 1024 * 1024)
        .read_to_end(&mut bytes)
        .is_ok()
    {
        match serde_json::from_slice(&bytes) {
            Ok(input) => studio.request(input).await,
            Err(_) => Err("Invalid Studio request".into()),
        }
    } else {
        Err("Could not read Studio request".into())
    };
    studio.stop().await;
    let response = match result {
        Ok(value) => json!({"value":value}),
        Err(message) => json!({"error":message}),
    };
    println!("{response}");
}
