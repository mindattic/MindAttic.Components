//! A host the app reaches per connect rather than keeps, as Electron Main's endpoint backends are (the Orchestrator's
//! `main/chatHost.ts`): `find_or_start` reads the backend's discovery and token files with the same checks as
//! `Backends`, and when none is live starts the host detached, one start shared by every connect waiting on it, reading
//! them every 250 ms for up to 60 s (the backend's `start_timeout` when set). The host makes its own token, so none is
//! handed to it; it outlives the app and is never supervised or stopped here. A relay puts the token on `session.hello`; it is not logged and never reaches the page.

use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use futures_util::future::{BoxFuture, FutureExt, Shared};

use crate::backend::{app_folder, detached_command, dev_project, discovery_folder, exe_candidates, is_process_alive, read_discovery, Backend, Live};

const START_TIMEOUT: Duration = Duration::from_secs(60);
const POLL: Duration = Duration::from_millis(250);

type Start = Shared<BoxFuture<'static, Result<Live, String>>>;

struct Inner {
    backend: Backend,
    /// A dev checkout's last resort: `runner` run on a script, its path from the Tauri project folder as `dev_path` is.
    script: Option<(String, String)>,
    folder: Option<PathBuf>,
}

/// One host found per connect, or started. The backend's discovery and token files, `exe_env`, `install_folder` and
/// `dev_path` are used as `Backends` uses them; its token and port variables are not. A clone shares the start.
#[derive(Clone)]
pub struct Endpoint {
    inner: Arc<Inner>,
    starting: Arc<Mutex<Option<Start>>>,
}

impl std::fmt::Debug for Endpoint {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.debug_struct("Endpoint").field("name", &self.inner.backend.name).finish_non_exhaustive()
    }
}

impl Endpoint {
    pub fn new(backend: Backend) -> Self {
        let folder = discovery_folder(&backend.app_folder);
        Self { inner: Arc::new(Inner { backend, script: None, folder }), starting: Arc::default() }
    }

    /// Searched after every exe, by an app run from cargo's `target` folder only: `runner <path>`.
    pub fn dev_script(self, runner: impl Into<String>, path: impl Into<String>) -> Self {
        let inner = Inner { backend: self.inner.backend.clone(), script: Some((runner.into(), path.into())), folder: self.inner.folder.clone() };
        Self { inner: Arc::new(inner), starting: Arc::default() }
    }

    /// The backend's name, which a relay opens it by.
    pub fn name(&self) -> &str {
        &self.inner.backend.name
    }

    /// The live host its discovery files describe, if any.
    pub fn find(&self) -> Option<Live> {
        self.inner.find()
    }

    /// The live host, else one started and waited for; concurrent calls share one start.
    pub async fn find_or_start(&self) -> Result<Live, String> {
        if let Some(live) = self.inner.find() {
            return Ok(live);
        }
        let start = {
            let mut starting = self.starting.lock().map_err(|_| format!("{} could not be started.", self.inner.backend.name))?;
            match starting.as_ref().filter(|start| start.peek().is_none()) {
                Some(start) => start.clone(),
                None => {
                    let start = self.inner.clone().start().boxed().shared();
                    *starting = Some(start.clone());
                    start
                }
            }
        };
        start.await
    }
}

impl Inner {
    fn find(&self) -> Option<Live> {
        read_discovery(&self.backend, self.folder.as_deref()?, is_process_alive).ok()
    }

    /// The files to start the host from, in order, each with the runner it needs, if any.
    fn launches(&self) -> Vec<(PathBuf, Option<&str>)> {
        let given = self.backend.exe_env.as_deref().and_then(|variable| std::env::var(variable).ok()).filter(|given| !given.is_empty());
        let app = app_folder();
        let mut exes = exe_candidates(&self.backend, given.as_deref(), &app);
        exes.dedup();
        let mut launches: Vec<(PathBuf, Option<&str>)> = exes.into_iter().map(|exe| (exe, None)).collect();
        if let (None, Some(project), Some((runner, path))) = (&given, dev_project(&app), &self.script) {
            launches.push((project.join(path), Some(runner.as_str())));
        }
        launches
    }

    async fn start(self: Arc<Self>) -> Result<Live, String> {
        let name = &self.backend.name;
        let launches = self.launches();
        let Some((file, runner)) = launches.iter().find(|(file, _)| file.is_file()) else {
            let searched: Vec<String> = launches.iter().map(|(file, _)| file.display().to_string()).collect();
            return Err(format!("{name} was not found. Searched: {}", searched.join("; ")));
        };
        eprintln!("[endpoint {name}] Starting {}.", file.display());
        let mut command = match runner {
            Some(runner) => {
                let mut command = detached_command(runner.as_ref(), file.parent());
                command.arg(file);
                command
            }
            None => detached_command(file.as_os_str(), file.parent()),
        };
        command.spawn().map_err(|_| format!("{name} could not be started."))?;
        let timeout = self.backend.start_timeout.unwrap_or(START_TIMEOUT);
        let deadline = Instant::now() + timeout;
        loop {
            if let Some(live) = self.find() {
                return Ok(live);
            }
            if Instant::now() >= deadline {
                return Err(format!("{name} did not write a live {} within {} s.", self.backend.discovery_file, timeout.as_secs()));
            }
            tokio::time::sleep(POLL).await;
        }
    }
}
