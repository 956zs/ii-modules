//! Stable exit-code contract (SPEC 1.0 §13). Skills and scripts rely on these.

pub const OK: i32 = 0;
pub const INTERNAL: i32 = 1;
pub const USAGE: i32 = 2;
pub const VALIDATION: i32 = 3;
pub const PROBE: i32 = 4;
pub const DEPENDENCY: i32 = 5;
pub const INTEGRITY: i32 = 6;
pub const STATE: i32 = 7;
pub const ANCHOR: i32 = 8;
pub const NEEDS_ALLOW_PATCHES: i32 = 9;
pub const PROTOCOL: i32 = 10;

/// Error carrying a specific exit code through the anyhow chain.
#[derive(Debug)]
pub struct ExitError {
    pub code: i32,
    pub message: String,
    /// Tells apart what the exit code does not; see `kind_of`.
    kind: Option<&'static str>,
}

impl std::fmt::Display for ExitError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.message)
    }
}

impl std::error::Error for ExitError {}

pub fn bail(code: i32, message: impl Into<String>) -> anyhow::Error {
    anyhow::Error::new(ExitError {
        code,
        message: message.into(),
        kind: None,
    })
}

/// A download that did not work. Same exit code as before (INTERNAL).
pub fn network(message: impl Into<String>) -> anyhow::Error {
    anyhow::Error::new(ExitError {
        code: INTERNAL,
        message: message.into(),
        kind: Some("network"),
    })
}

/// Something else that is installed needs it.
pub fn still_needed(message: impl Into<String>) -> anyhow::Error {
    anyhow::Error::new(ExitError {
        code: DEPENDENCY,
        message: message.into(),
        kind: Some("needed"),
    })
}

/// The PC is locked, so the shell must not reload.
pub fn locked(message: impl Into<String>) -> anyhow::Error {
    anyhow::Error::new(ExitError {
        code: STATE,
        message: message.into(),
        kind: Some("locked"),
    })
}

/// The same error once more, for another module it also stops.
pub fn again(error: &anyhow::Error) -> anyhow::Error {
    anyhow::Error::new(ExitError {
        code: code_of(error),
        message: error.to_string(),
        kind: error.downcast_ref::<ExitError>().and_then(|e| e.kind),
    })
}

/// Map an anyhow error to its exit code (INTERNAL if untagged).
pub fn code_of(err: &anyhow::Error) -> i32 {
    err.downcast_ref::<ExitError>()
        .map(|e| e.code)
        .unwrap_or(INTERNAL)
}

/// The same as a word, for `--json` readers.
pub fn kind_of(err: &anyhow::Error) -> &'static str {
    if let Some(kind) = err.downcast_ref::<ExitError>().and_then(|e| e.kind) {
        return kind;
    }
    match code_of(err) {
        USAGE => "usage",
        VALIDATION => "validation",
        PROBE => "incompatible",
        DEPENDENCY => "dependency",
        INTEGRITY => "integrity",
        STATE => "state",
        ANCHOR => "anchor",
        NEEDS_ALLOW_PATCHES => "needs-allow-patches",
        PROTOCOL => "protocol",
        _ => "internal",
    }
}
