use base64::prelude::{Engine as _, BASE64_STANDARD};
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
