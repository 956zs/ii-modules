//! Temporary directories under `$STATE/tmp` that clean up after themselves.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::Duration;

use anyhow::Result;

use crate::paths;

/// Older leftovers can only come from a crash: no operation runs this long.
const STALE_AFTER: Duration = Duration::from_secs(24 * 60 * 60);

static SEQUENCE: AtomicU32 = AtomicU32::new(0);

#[derive(Debug)]
pub struct Scratch(PathBuf);

impl Scratch {
    pub fn new(label: &str) -> Result<Scratch> {
        Self::new_in(&paths::tmp_dir(), label)
    }

    fn new_in(base: &Path, label: &str) -> Result<Scratch> {
        sweep(base);
        let dir = base.join(format!(
            "{label}-{}-{}-{}",
            crate::registry::now_epoch(),
            std::process::id(),
            SEQUENCE.fetch_add(1, Ordering::Relaxed)
        ));
        std::fs::create_dir_all(&dir)?;
        Ok(Scratch(dir))
    }

    pub fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn sweep(base: &Path) {
    let Ok(entries) = std::fs::read_dir(base) else {
        return;
    };
    for entry in entries.flatten() {
        let stale = entry
            .metadata()
            .and_then(|meta| meta.modified())
            .ok()
            .and_then(|at| at.elapsed().ok())
            .is_some_and(|age| age > STALE_AFTER);
        if stale && entry.path().is_dir() {
            let _ = std::fs::remove_dir_all(entry.path());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scratch_dirs_are_unique_and_removed_on_drop() {
        let base = std::env::temp_dir().join(format!("iimp-scratch-{}", std::process::id()));
        let first = Scratch::new_in(&base, "x").unwrap();
        let second = Scratch::new_in(&base, "x").unwrap();
        assert_ne!(first.path(), second.path());
        std::fs::write(first.path().join("file"), "data").unwrap();
        let gone = first.path().to_path_buf();
        drop(first);
        assert!(!gone.exists());
        assert!(second.path().is_dir());
        drop(second);
        let _ = std::fs::remove_dir_all(base);
    }

    #[test]
    fn sweep_removes_only_old_directories() {
        let base = std::env::temp_dir().join(format!("iimp-sweep-{}", std::process::id()));
        let (old, fresh) = (base.join("old"), base.join("fresh"));
        std::fs::create_dir_all(&old).unwrap();
        std::fs::create_dir_all(&fresh).unwrap();
        let past = std::time::SystemTime::now() - STALE_AFTER - Duration::from_secs(60);
        std::fs::File::open(&old)
            .unwrap()
            .set_modified(past)
            .unwrap();
        sweep(&base);
        assert!(!old.exists());
        assert!(fresh.exists());
        let _ = std::fs::remove_dir_all(base);
    }
}
