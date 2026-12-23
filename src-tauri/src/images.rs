// Only inline raster data crosses the bridge. No URLs, path lookups or SVG.
use crate::process::Result;
use base64::prelude::{Engine as _, BASE64_STANDARD};
use serde_json::{json, Value};

pub const VIEWPORT: &str = "Studio viewport · approved visual reference";
pub fn valid(url: &str) -> bool {
    let Some((prefix, data)) = url.split_once(',') else {
        return false;
    };
    if data.len() > 4 * 1024 * 1024 {
        return false;
    }
    let signature: &[u8] = match prefix {
        "data:image/png;base64" => b"\x89PNG\r\n\x1a\n",
        "data:image/jpeg;base64" => b"\xff\xd8\xff",
        _ => return false,
    };
    BASE64_STANDARD
        .decode(data)
        .is_ok_and(|d| d.starts_with(signature))
}

#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Prompt {
    pub text: String,
    pub images: Vec<String>,
}
impl Prompt {
    pub fn input(&self) -> Result<Vec<Value>> {
        if self.text.trim().is_empty() {
            return Err("Enter a prompt.".into());
        }
        if self.images.len() > 3 || self.images.iter().any(|s| !valid(s)) {
            return Err("Attach up to three PNG or JPEG images, each under 3 MiB.".into());
        }
        let mut input = vec![json!({"type":"text","text":self.text,"text_elements":[]})];
        input.extend(
            self.images
                .iter()
                .map(|url| json!({"type":"image","url":url})),
        );
        Ok(input)
    }
}
#[test]
fn rejects_external_images_and_mismatched_data() {
    for url in [
        "file:///path",
        "https://example.com/a.jpg",
        "data:image/svg+xml;base64,QQ==",
        "data:image/png;base64,QQ==",
    ] {
        assert!(!valid(url))
    }
    assert!(Prompt {
        text: "look".into(),
        images: vec!["data:image/jpeg;base64,/9j/".into(); 4]
    }
    .input()
    .is_err());
}
