//! Serialized MCP stdio transport for a local engine. Never logs frames or stderr.
use crate::process::Result;
use serde_json::{json, Value};
use std::{process::Stdio, time::Duration};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    process::{Child, ChildStdin, ChildStdout, Command},
    time::timeout,
};

pub struct Server {
    child: Child,
    input: ChildStdin,
    output: BufReader<ChildStdout>,
    next: u64,
}

impl Server {
    pub async fn launch(mut command: Command) -> Result<Self> {
        #[cfg(windows)]
        command.creation_flags(0x08000000);
        let mut child = command
            .env_remove("OPENAI_API_KEY")
            .env_remove("CODEX_API_KEY")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true)
            .spawn()
            .map_err(|_| "Could not start the engine MCP server.")?;
        let mut server = Self {
            input: child.stdin.take().unwrap(),
            output: BufReader::new(child.stdout.take().unwrap()),
            child,
            next: 0,
        };
        let init = server
            .call(
                "initialize",
                json!({
                    "protocolVersion":"2025-11-25","capabilities":{},
                    "clientInfo":{"name":"vertex_code","version":env!("CARGO_PKG_VERSION")}
                }),
            )
            .await?;
        if !init["capabilities"]["tools"].is_object() {
            return Err("This server does not support MCP tools.".into());
        }
        server
            .write(json!({"jsonrpc":"2.0","method":"notifications/initialized"}))
            .await?;
        Ok(server)
    }

    async fn write(&mut self, message: Value) -> Result<()> {
        let mut line = message.to_string().into_bytes();
        line.push(b'\n');
        self.input
            .write_all(&line)
            .await
            .map_err(|_| "MCP disconnected.".into())
    }

    pub async fn call(&mut self, method: &str, params: Value) -> Result<Value> {
        timeout(Duration::from_secs(18), self.exchange(method, params))
            .await
            .map_err(|_| "Studio timed out. Check the connection before retrying.")?
    }

    async fn exchange(&mut self, method: &str, params: Value) -> Result<Value> {
        self.next += 1;
        self.write(json!({"jsonrpc":"2.0","id":self.next,"method":method,"params":params}))
            .await?;
        loop {
            let mut line = Vec::new();
            loop {
                let buf = self
                    .output
                    .fill_buf()
                    .await
                    .map_err(|_| "Studio disconnected.")?;
                if buf.is_empty() {
                    return Err("Studio disconnected.".into());
                }
                let end = buf.iter().position(|c| *c == b'\n');
                let n = end.unwrap_or(buf.len());
                if line.len() + n > 8 * 1024 * 1024 {
                    return Err("Studio response too large. Narrow the query.".into());
                }
                line.extend_from_slice(&buf[..n]);
                self.output.consume(n + usize::from(end.is_some()));
                if end.is_some() {
                    break;
                }
            }
            let mut response: Value =
                serde_json::from_slice(&line).map_err(|_| "Invalid engine MCP response.")?;
            if response.get("method").is_some() {
                if let Some(id) = response.get("id") {
                    self.write(json!({"jsonrpc":"2.0","id":id,"error":{"code":-32601,"message":"Unsupported client request"}})).await?;
                }
                continue;
            }
            if response["id"] != self.next {
                continue;
            }
            if response.get("error").is_some() {
                return Err("Studio rejected the MCP request. Refresh the connection.".into());
            }
            return Ok(response["result"].take());
        }
    }

    pub async fn stop(mut self) {
        let _ = self.input.shutdown().await;
        drop(self.input);
        if timeout(Duration::from_secs(1), self.child.wait())
            .await
            .is_err()
        {
            let _ = self.child.kill().await;
        }
    }
}
