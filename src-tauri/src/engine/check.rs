//! F94 connection check. Every step is local. Nothing here dials an outside service (D-56).

use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter};

use super::TorrentEngine;
use super::guard::NetInterface;
use crate::settings::{Downloads, Settings};

const STEP_GAP: Duration = Duration::from_millis(160);

#[derive(Clone, Copy, PartialEq, Eq)]
enum StepState {
    Ok,
    Warn,
    Bad,
}

impl StepState {
    fn as_str(self) -> &'static str {
        match self {
            Self::Ok => "ok",
            Self::Warn => "warn",
            Self::Bad => "bad",
        }
    }
}

struct Planned {
    id: &'static str,
    state: StepState,
    detail: String,
}

#[derive(Serialize)]
struct NetCheckEvent<'a> {
    handle: &'a str,
    step: NetCheckStepBody<'a>,
    #[serde(skip_serializing_if = "Option::is_none")]
    diagnosis: Option<&'a str>,
}

#[derive(Serialize)]
struct NetCheckStepBody<'a> {
    id: &'a str,
    state: &'a str,
    detail: &'a str,
}

impl TorrentEngine {
    /// Streams `enten:net-check` and finishes with one sentence. Returns nothing to the caller.
    pub async fn run_net_check(&self, app: &AppHandle, settings: &Settings, handle: &str) {
        self.sample_inbound();
        let seen = self.inbound_peers_last_hour();
        let ifaces = Self::net_interfaces();
        let mut steps = vec![
            internet_step(&ifaces),
            connection_step(&settings.downloads, &ifaces),
            port_step(seen),
        ];
        #[cfg(not(target_os = "android"))]
        steps.push(upnp_step(settings.downloads.upnp));
        steps.push(dht_step());
        steps.push(trackers_step());
        let diagnosis = diagnosis(&steps);
        let last = steps.len().saturating_sub(1);
        for (index, step) in steps.iter().enumerate() {
            emit(app, handle, step.id, "run", "", None);
            tokio::time::sleep(STEP_GAP).await;
            let sentence = (index == last).then_some(diagnosis.as_str());
            emit(
                app,
                handle,
                step.id,
                step.state.as_str(),
                &step.detail,
                sentence,
            );
            if sentence.is_none() {
                tokio::time::sleep(STEP_GAP).await;
            }
        }
    }
}

fn emit(
    app: &AppHandle,
    handle: &str,
    id: &str,
    state: &str,
    detail: &str,
    diagnosis: Option<&str>,
) {
    let _ = app.emit(
        "enten:net-check",
        &NetCheckEvent {
            handle,
            step: NetCheckStepBody { id, state, detail },
            diagnosis,
        },
    );
}

fn internet_step(ifaces: &[NetInterface]) -> Planned {
    if ifaces.iter().any(|iface| iface.up) {
        return Planned {
            id: "internet",
            state: StepState::Ok,
            detail: "A local route is up.".to_string(),
        };
    }
    Planned {
        id: "internet",
        state: StepState::Bad,
        detail: "No internet.".to_string(),
    }
}

fn connection_step(downloads: &Downloads, ifaces: &[NetInterface]) -> Planned {
    let bound = downloads
        .bind_interface
        .as_deref()
        .filter(|name| !name.is_empty());
    if let Some(name) = bound {
        let known = ifaces.iter().find(|iface| iface.name == name);
        let up = known.is_some_and(|iface| iface.up);
        let label = known
            .map(|iface| iface.label.clone())
            .unwrap_or_else(|| name.to_string());
        return Planned {
            id: "connection",
            state: if up { StepState::Ok } else { StepState::Warn },
            detail: label,
        };
    }
    if let Some(iface) = ifaces.iter().find(|iface| iface.up) {
        return Planned {
            id: "connection",
            state: StepState::Ok,
            detail: iface.label.clone(),
        };
    }
    Planned {
        id: "connection",
        state: StepState::Warn,
        detail: String::new(),
    }
}

/// Passive (D-56). A zero count is a warning. This never says the port is closed.
fn port_step(count: u64) -> Planned {
    if count > 0 {
        return Planned {
            id: "port",
            state: StepState::Ok,
            detail: format!("Reachable: {count} peers connected to you in the last hour"),
        };
    }
    Planned {
        id: "port",
        state: StepState::Warn,
        detail: "No peer has connected to you yet. That doesn't prove the port is closed."
            .to_string(),
    }
}

#[cfg(not(target_os = "android"))]
fn upnp_step(enabled: bool) -> Planned {
    if enabled {
        return Planned {
            id: "upnp",
            state: StepState::Ok,
            detail: "UPnP enabled".to_string(),
        };
    }
    Planned {
        id: "upnp",
        state: StepState::Warn,
        detail: "UPnP is off.".to_string(),
    }
}

fn dht_step() -> Planned {
    Planned {
        id: "dht",
        state: StepState::Warn,
        detail: "DHT status is not exposed by the engine yet".to_string(),
    }
}

fn trackers_step() -> Planned {
    Planned {
        id: "trackers",
        state: StepState::Warn,
        detail: "Tracker answers are not exposed by the engine yet".to_string(),
    }
}

fn diagnosis(steps: &[Planned]) -> String {
    if steps
        .iter()
        .any(|step| step.id == "internet" && step.state == StepState::Bad)
    {
        return "No internet.".to_string();
    }
    if steps
        .iter()
        .any(|step| step.id == "port" && step.state == StepState::Warn)
    {
        return "No peer has connected to you yet. That doesn't prove the port is closed."
            .to_string();
    }
    if steps
        .iter()
        .any(|step| step.id == "upnp" && step.state == StepState::Warn)
    {
        return "UPnP is off, so a router may not be forwarding the port.".to_string();
    }
    if steps
        .iter()
        .any(|step| step.id == "port" && step.state == StepState::Ok)
    {
        return "Peers have connected to you in the last hour.".to_string();
    }
    "The check finished. DHT and tracker status are not available from the engine.".to_string()
}
