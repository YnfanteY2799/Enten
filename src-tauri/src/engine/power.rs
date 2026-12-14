//! F101 laptop / metered awareness.

use std::collections::HashSet;

use serde::Serialize;

use crate::settings::{Power, PowerAction};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum AppliedPower {
    #[default]
    None,
    Throttle,
    Pause,
}

/// What the power loop has applied so far, so a later poll can undo it.
#[derive(Debug, Default)]
pub struct PowerRuntime {
    pub applied: AppliedPower,
    /// Torrent ids paused in the backend by a `Pause` decision (DB state left alone).
    pub held: HashSet<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PowerStatus {
    pub on_battery: bool,
    pub battery_pct: Option<u8>,
    pub metered: bool,
    pub applied: AppliedPower,
}

/// What the engine should do given current OS signals and settings.
pub fn decide(settings: &Power, on_battery: bool, metered: bool) -> AppliedPower {
    let battery = if on_battery {
        settings.on_battery
    } else {
        PowerAction::None
    };
    let meter = if metered {
        settings.on_metered
    } else {
        PowerAction::None
    };
    // Pause wins over throttle when either rule asks for it.
    match (battery, meter) {
        (PowerAction::Pause, _) | (_, PowerAction::Pause) => AppliedPower::Pause,
        (PowerAction::Throttle, _) | (_, PowerAction::Throttle) => AppliedPower::Throttle,
        _ => AppliedPower::None,
    }
}

pub fn status(settings: &Power) -> PowerStatus {
    let (on_battery, battery_pct) = battery_state();
    let metered = is_metered();
    PowerStatus {
        on_battery,
        battery_pct,
        metered,
        applied: decide(settings, on_battery, metered),
    }
}

#[cfg(windows)]
fn battery_state() -> (bool, Option<u8>) {
    // SYSTEM_POWER_STATUS via windows-sys would need an extra dep; use a tiny FFI.
    #[repr(C)]
    struct SystemPowerStatus {
        ac_line_status: u8,
        battery_flag: u8,
        battery_life_percent: u8,
        system_status_flag: u8,
        battery_life_time: u32,
        battery_full_life_time: u32,
    }
    unsafe extern "system" {
        fn GetSystemPowerStatus(status: *mut SystemPowerStatus) -> i32;
    }
    let mut status = SystemPowerStatus {
        ac_line_status: 0,
        battery_flag: 0,
        battery_life_percent: 255,
        system_status_flag: 0,
        battery_life_time: 0,
        battery_full_life_time: 0,
    };
    // SAFETY: GetSystemPowerStatus writes into our stack struct.
    let ok = unsafe { GetSystemPowerStatus(&mut status) };
    if ok == 0 {
        return (false, None);
    }
    let on_battery = status.ac_line_status == 0;
    let pct = if status.battery_life_percent <= 100 {
        Some(status.battery_life_percent)
    } else {
        None
    };
    (on_battery, pct)
}

#[cfg(not(windows))]
fn battery_state() -> (bool, Option<u8>) {
    // ponytail: Linux/macOS full IOKit/UPower wiring later. Offline desktop = AC.
    (false, None)
}

#[cfg(windows)]
fn is_metered() -> bool {
    // GetNetworkConnectivityHint (iphlpapi, Win10 2004+): Fixed/Variable = metered.
    #[repr(C)]
    struct ConnectivityHint {
        connectivity_level: u32,
        connectivity_cost: u32,
        approaching_data_limit: u8,
        over_data_limit: u8,
        roaming: u8,
    }
    const COST_FIXED: u32 = 2;
    const COST_VARIABLE: u32 = 3;
    #[link(name = "iphlpapi")]
    unsafe extern "system" {
        fn GetNetworkConnectivityHint(hint: *mut ConnectivityHint) -> u32;
    }
    let mut hint = ConnectivityHint {
        connectivity_level: 0,
        connectivity_cost: 0,
        approaching_data_limit: 0,
        over_data_limit: 0,
        roaming: 0,
    };
    // SAFETY: API writes into our stack struct; ERROR_SUCCESS is 0.
    let err = unsafe { GetNetworkConnectivityHint(&mut hint) };
    if err != 0 {
        return false;
    }
    hint.connectivity_cost == COST_FIXED
        || hint.connectivity_cost == COST_VARIABLE
        || hint.over_data_limit != 0
        || hint.roaming != 0
}

#[cfg(not(windows))]
fn is_metered() -> bool {
    // ponytail: macOS NWPath / Linux NetworkManager Metered not wired yet.
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pause_wins_over_throttle() {
        let settings = Power {
            on_battery: PowerAction::Throttle,
            on_metered: PowerAction::Pause,
            throttle_pct: 30,
            resume_on_power: true,
        };
        assert_eq!(decide(&settings, true, true), AppliedPower::Pause);
        assert_eq!(decide(&settings, true, false), AppliedPower::Throttle);
        assert_eq!(decide(&settings, false, false), AppliedPower::None);
    }

    #[test]
    fn none_when_plugged_and_unmetered() {
        let settings = Power::default();
        assert_eq!(decide(&settings, false, false), AppliedPower::None);
    }
}
