//! `--json`: machine output. One JSON object per line on stdout; the last line
//! is always the result:
//!
//! ```text
//! {"event":"wait"}
//! {"event":"stage","id":"screentime","stage":"download"}
//! {"event":"result","ok":true,"code":0,"data":{...}}
//! ```
//!
//! The store in the shell runs iimod this way and may go away at any moment
//! (someone closes the settings window). An operation must then still finish,
//! so in this mode nothing on the way can fail on a closed pipe: the human
//! output goes to `$STATE/iimod.log` and event writes ignore errors.

use std::fs::File;
use std::io::{Seek, SeekFrom, Write};
use std::os::fd::{AsRawFd, FromRawFd};
use std::sync::{Mutex, OnceLock};

use anyhow::Result;
use serde_json::{json, Value};

use crate::exit;
use crate::paths;

const LOG_MAX_BYTES: u64 = 256 * 1024;

struct Sink {
    out: Mutex<File>,
    data: Mutex<Value>,
}

static SINK: OnceLock<Sink> = OnceLock::new();

pub fn enabled() -> bool {
    SINK.get().is_some()
}

/// Switch to machine output for the rest of the process.
pub fn start() -> Result<()> {
    let log = open_log().or_else(|_| File::options().write(true).open("/dev/null"))?;
    // SAFETY: plain fd duplication of the process's own stdout/stderr, done
    // once at startup before any other thread exists.
    let out = unsafe {
        libc::signal(libc::SIGPIPE, libc::SIG_IGN);
        let events = libc::fcntl(1, libc::F_DUPFD_CLOEXEC, 3);
        if events < 0 || libc::dup2(log.as_raw_fd(), 1) < 0 || libc::dup2(log.as_raw_fd(), 2) < 0 {
            return Err(std::io::Error::last_os_error().into());
        }
        File::from_raw_fd(events)
    };
    let _ = SINK.set(Sink {
        out: Mutex::new(out),
        data: Mutex::new(Value::Null),
    });
    Ok(())
}

fn open_log() -> std::io::Result<File> {
    std::fs::create_dir_all(paths::state_root())?;
    let mut log = File::options()
        .create(true)
        .append(true)
        .open(paths::state_root().join("iimod.log"))?;
    if log.metadata()?.len() > LOG_MAX_BYTES {
        log.set_len(0)?;
        log.seek(SeekFrom::Start(0))?;
    }
    writeln!(
        log,
        "── {} {:?}",
        crate::registry::now_epoch(),
        std::env::args().skip(1).collect::<Vec<_>>()
    )?;
    Ok(log)
}

pub fn emit(event: Value) {
    if let Some(sink) = SINK.get() {
        let mut out = sink.out.lock().unwrap();
        let _ = writeln!(out, "{event}").and_then(|_| out.flush());
    }
}

/// Progress of one module's operation.
pub fn stage(id: &str, stage: &str) {
    emit(json!({ "event": "stage", "id": id, "stage": stage }));
}

/// The payload of the final result line.
pub fn set_data(data: Value) {
    if let Some(sink) = SINK.get() {
        *sink.data.lock().unwrap() = data;
    }
}

/// Emit the result line and return the exit code.
pub fn finish(result: &Result<()>) -> i32 {
    let data = SINK
        .get()
        .map(|sink| sink.data.lock().unwrap().take())
        .unwrap_or_default();
    let mut event = json!({ "event": "result", "ok": result.is_ok() });
    let code = match result {
        Ok(()) => exit::OK,
        Err(error) => {
            eprintln!("error: {error}");
            event["kind"] = json!(exit::kind_of(error));
            event["message"] = json!(error.to_string());
            exit::code_of(error)
        }
    };
    event["code"] = json!(code);
    if !data.is_null() {
        event["data"] = data;
    }
    emit(event);
    code
}
