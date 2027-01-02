//! F101 laptop / metered awareness, and the F82 Gaming mode and *Only download while idle* switches.
//!
//! All four end in the same two levers: pause every transfer, or lower the speed limit.

use std::collections::HashSet;
use std::time::Duration;

use serde::Serialize;
use tokio::sync::Notify;

use super::games;
use super::week::{self, Speed};
use crate::clock::now_ms;
use crate::settings::{BandwidthRules, GamingAction, GamingMode, Power, PowerAction, Settings};
use chrono::{Local, TimeZone};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum AppliedPower {
    #[default]
    None,
    Throttle,
    Pause,
}

/// Why transfers are paused or slower than the user's own limit. The first one that applies names it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum PowerReason {
    Gaming,
    /// *Only download while idle* is on and someone is using the computer.
    Away,
    /// This hour of the week (F29).
    Week,
    Metered,
    Battery,
}

/// What the power loop has applied so far, so a later poll can undo it.
#[derive(Debug)]
pub struct PowerRuntime {
    pub applied: AppliedPower,
    /// Torrent ids paused in the backend by a `Pause` decision (DB state left alone).
    pub held: HashSet<i64>,
    pub reason: Option<PowerReason>,
    /// KiB/s ceiling for downloads, and the one for uploads (Gaming mode, and the slow hours of the week).
    pub cap_kbps: Option<u64>,
    pub cap_up_kbps: Option<u64>,
    /// Whether the last pause resumes on its own when it ends.
    pub resume: bool,
}

impl Default for PowerRuntime {
    fn default() -> Self {
        Self {
            applied: AppliedPower::None,
            held: HashSet::new(),
            reason: None,
            cap_kbps: None,
            cap_up_kbps: None,
            resume: true,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PowerStatus {
    pub on_battery: bool,
    pub battery_pct: Option<u8>,
    /// Windows' battery saver (energy saver on Windows 11) is on, plugged in or not. Scheduled source checks and
    /// the daily repository look wait while it is (F83); downloads follow `power.onBattery` instead.
    pub battery_saver: bool,
    pub metered: bool,
    pub applied: AppliedPower,
    pub reason: Option<PowerReason>,
    pub cap_kbps: Option<u64>,
    /// Gaming mode is on now, by hand or because a game runs, whatever `reason` names first.
    pub gaming: bool,
    /// The file name of the game that *Auto* found.
    pub game: Option<String>,
    /// This system can tell when a game runs.
    pub games_supported: bool,
    /// This system can tell how long the keyboard and mouse have been still.
    pub idle_supported: bool,
    /// *Only download while idle* is on and nobody has touched the computer for long enough.
    pub away: bool,
    /// What this hour of the week says, also while something stricter counts. `None`: it is switched off.
    pub week: Option<Speed>,
    /// When another speed begins, in milliseconds. `None`: the whole week is the same.
    pub week_until: Option<i64>,
    /// The user said *Full speed*, and until then the week does not count.
    pub week_skipped_until: Option<i64>,
    #[serde(skip)]
    pub cap_up_kbps: Option<u64>,
    #[serde(skip)]
    pub resume: bool,
}

/// What the OS says right now.
///
/// Trap: the power loop no longer looks every 2 s. Something new here has to wake it ([`look_again`]) or be named in
/// [`rests`], or it is seen up to 30 s late.
#[derive(Debug, Clone, Copy, Default)]
pub struct Signals {
    pub on_battery: bool,
    pub metered: bool,
    /// A game runs. Only looked at while Gaming mode is on *Auto*.
    pub game: bool,
    /// Seconds since the last keyboard or mouse input; `None` where the OS cannot say.
    pub idle_secs: Option<u64>,
    /// What this hour of the week says.
    pub week: Speed,
}

/// What the engine should do.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Decision {
    pub gaming: bool,
    pub applied: AppliedPower,
    pub reason: Option<PowerReason>,
    pub cap_kbps: Option<u64>,
    pub cap_up_kbps: Option<u64>,
    /// False only when a battery or metered pause should wait for the user (`power.resumeOnPower` off).
    pub resume: bool,
}

/// What the engine should do given current OS signals and settings.
///
/// Trap: when idle time cannot be read, *Only download while idle* pauses nothing. The page shows the switch
/// disabled with a sentence instead (`download-controls.md` §6).
pub fn decide(power: &Power, rules: &BandwidthRules, signals: Signals) -> Decision {
    let battery = if signals.on_battery {
        power.on_battery
    } else {
        PowerAction::None
    };
    let meter = if signals.metered {
        power.on_metered
    } else {
        PowerAction::None
    };
    let gaming = match rules.gaming_mode {
        GamingMode::Off => false,
        GamingMode::On => true,
        GamingMode::Auto => signals.game,
    };
    let gaming_pause = gaming && rules.gaming_action == GamingAction::Pause;
    let game_cap =
        (gaming && rules.gaming_action == GamingAction::Limit).then_some(rules.gaming_limit_kbps);
    let slow = signals.week == Speed::Slow;
    // Whatever is stricter counts.
    let lower = |of_week: u64| {
        let of_week = slow.then_some(of_week);
        game_cap.into_iter().chain(of_week).min()
    };
    let cap_kbps = lower(rules.slow_down_kbps);
    let cap_up_kbps = lower(rules.slow_up_kbps);
    let busy = rules.idle_only
        && signals
            .idle_secs
            .is_some_and(|secs| secs < rules.idle_after_min * 60);
    let power_pause = battery == PowerAction::Pause || meter == PowerAction::Pause;
    // Pause wins over a lower limit, and the user's own switches are named before the laptop's.
    let (applied, reason) = if gaming_pause {
        (AppliedPower::Pause, Some(PowerReason::Gaming))
    } else if busy {
        (AppliedPower::Pause, Some(PowerReason::Away))
    } else if signals.week == Speed::Paused {
        (AppliedPower::Pause, Some(PowerReason::Week))
    } else if meter == PowerAction::Pause {
        (AppliedPower::Pause, Some(PowerReason::Metered))
    } else if battery == PowerAction::Pause {
        (AppliedPower::Pause, Some(PowerReason::Battery))
    } else {
        let applied = if battery == PowerAction::Throttle || meter == PowerAction::Throttle {
            AppliedPower::Throttle
        } else {
            AppliedPower::None
        };
        let reason = if game_cap.is_some() {
            Some(PowerReason::Gaming)
        } else if slow {
            Some(PowerReason::Week)
        } else if meter == PowerAction::Throttle {
            Some(PowerReason::Metered)
        } else if battery == PowerAction::Throttle {
            Some(PowerReason::Battery)
        } else {
            None
        };
        (applied, reason)
    };
    Decision {
        gaming,
        applied,
        reason,
        cap_kbps,
        cap_up_kbps,
        resume: !power_pause || power.resume_on_power,
    }
}

/// Whether the network costs by the megabyte.
pub fn metered() -> bool {
    is_metered()
}

/// Whether the computer runs on its battery now.
pub fn on_battery() -> bool {
    battery_state().on_battery
}

pub fn status(settings: &Settings) -> PowerStatus {
    let rules = settings.bandwidth_rules();
    let Battery {
        on_battery,
        pct: battery_pct,
        saver: battery_saver,
    } = battery_state();
    let game = if rules.gaming_mode == GamingMode::Auto {
        games::running(&settings.not_games())
    } else {
        None
    };
    let now = now_ms();
    let hour = settings.week().and_then(|cells| {
        let here = Local.timestamp_millis_opt(now).earliest()?;
        Some(week::now(cells, &here))
    });
    let week_skipped_until = settings.week_skipped_until(now);
    let signals = Signals {
        on_battery,
        metered: is_metered(),
        game: game.is_some(),
        idle_secs: if rules.idle_only {
            idle_seconds()
        } else {
            None
        },
        week: hour
            .filter(|_| week_skipped_until.is_none())
            .map_or(Speed::Full, |hour| hour.speed),
    };
    let decision = decide(&settings.power, &rules, signals);
    PowerStatus {
        on_battery,
        battery_pct,
        battery_saver,
        metered: signals.metered,
        applied: decision.applied,
        reason: decision.reason,
        cap_kbps: decision.cap_kbps,
        gaming: decision.gaming,
        game,
        games_supported: games::SUPPORTED,
        idle_supported: IDLE_SUPPORTED,
        away: rules.idle_only
            && signals
                .idle_secs
                .is_some_and(|secs| secs >= rules.idle_after_min * 60),
        week: hour.map(|hour| hour.speed),
        week_until: hour.and_then(|hour| hour.until),
        week_skipped_until,
        cap_up_kbps: decision.cap_up_kbps,
        resume: decision.resume,
    }
}

/// Signalled when the power loop has to look again before its rest is over.
static NEWS: Notify = Notify::const_new();

/// The rules changed. The power loop looks again, and decides anew how long it may rest.
pub fn look_again() {
    NEWS.notify_one();
}

/// Waits until the system says that the battery or the network changed, or somebody that the rules did.
pub async fn news() {
    NEWS.notified().await;
}

/// How long the power loop may wait for [`news`] after a look that found `status`. `None`: it has to look again at
/// once, because nobody says when a game starts, when the keyboard was last touched, or whether Enten is in use while
/// Gaming mode is on.
pub fn rests(status: &PowerStatus, rules: &BandwidthRules, now: i64) -> Option<Duration> {
    if rules.gaming_mode != GamingMode::Off || rules.idle_only {
        return None;
    }
    // The hour of the week and *Full speed* end by the clock.
    let ends = status
        .week_until
        .into_iter()
        .chain(status.week_skipped_until);
    let left = ends
        .min()
        .map(|at| Duration::from_millis(at.saturating_sub(now).max(0) as u64));
    Some(left.map_or(super::RESTS, |left| left.min(super::RESTS)))
}

/// Asks the system to say when the power source, the battery or what the network costs changes, for the rest of the
/// process. Call once. False: it does not say all of it, and has to be asked again and again.
#[cfg(windows)]
pub fn watch_system() -> bool {
    use std::ffi::c_void;

    use windows::Win32::Networking::WinSock::NL_NETWORK_CONNECTIVITY_HINT;

    unsafe extern "system" fn battery(_: *const c_void, _: u32, _: *const c_void) -> u32 {
        NEWS.notify_one();
        0
    }
    unsafe extern "system" fn network(_: *const c_void, _: NL_NETWORK_CONNECTIVITY_HINT) {
        NEWS.notify_one();
    }
    // Both are asked for, also when the first one fails.
    let battery = windows_only::watch_battery(battery);
    windows_only::watch_network(network) && battery
}

#[cfg(not(windows))]
pub fn watch_system() -> bool {
    // ponytail: nothing is read on macOS and Linux yet (see `battery_state`), so nothing is watched either.
    false
}

#[cfg(windows)]
mod windows_only {
    use std::ffi::c_void;

    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::NetworkManagement::IpHelper::NotifyNetworkConnectivityHintChange;
    use windows::Win32::Networking::WinSock::NL_NETWORK_CONNECTIVITY_HINT;
    use windows::core::GUID;

    pub type BatteryTold = unsafe extern "system" fn(*const c_void, u32, *const c_void) -> u32;
    pub type NetworkTold = unsafe extern "system" fn(*const c_void, NL_NETWORK_CONNECTIVITY_HINT);

    /// `GUID_ACDC_POWER_SOURCE`, `GUID_BATTERY_PERCENTAGE_REMAINING` and `GUID_POWER_SAVING_STATUS`.
    const SETTINGS: [GUID; 3] = [
        GUID::from_u128(0x5d3e9a59_e9d5_4b00_a6bd_ff34ff516548),
        GUID::from_u128(0xa7ad8041_b45a_4cae_87a3_eecbb468a9e1),
        GUID::from_u128(0xe00958c0_c213_4ace_ac77_fecced2eeea5),
    ];

    /// Calls `told` when the computer goes to its battery or back, when the charge changes, and when battery saver is
    /// switched. Windows also calls it once at the start, for each of the three.
    pub fn watch_battery(told: BatteryTold) -> bool {
        /// `DEVICE_NOTIFY_SUBSCRIBE_PARAMETERS`.
        #[repr(C)]
        struct Subscriber {
            told: BatteryTold,
            context: *const c_void,
        }
        const DEVICE_NOTIFY_CALLBACK: u32 = 2;
        #[link(name = "powrprof")]
        unsafe extern "system" {
            fn PowerSettingRegisterNotification(
                setting: *const GUID,
                flags: u32,
                recipient: *const Subscriber,
                registration: *mut *mut c_void,
            ) -> u32;
        }
        // Never freed: the watch is never cancelled, and nothing says how long Windows reads it.
        let subscriber: &'static Subscriber = Box::leak(Box::new(Subscriber {
            told,
            context: std::ptr::null(),
        }));
        SETTINGS.iter().all(|setting| {
            let mut registration = std::ptr::null_mut();
            // SAFETY: every pointer is to something that lives for the call or longer, and ERROR_SUCCESS is 0.
            unsafe {
                PowerSettingRegisterNotification(
                    setting,
                    DEVICE_NOTIFY_CALLBACK,
                    subscriber,
                    &mut registration,
                ) == 0
            }
        })
    }

    /// Calls `told` when the network becomes metered or stops being so (Windows 10 2004 and later), and once at the
    /// start.
    pub fn watch_network(told: NetworkTold) -> bool {
        let mut handle = HANDLE::default();
        // SAFETY: `handle` is ours, and the watch is never cancelled.
        unsafe { NotifyNetworkConnectivityHintChange(Some(told), None, true, &mut handle) }.is_ok()
    }
}

const IDLE_SUPPORTED: bool = cfg!(windows);

#[cfg(windows)]
fn idle_seconds() -> Option<u64> {
    #[repr(C)]
    struct LastInputInfo {
        size: u32,
        time: u32,
    }
    #[link(name = "user32")]
    unsafe extern "system" {
        fn GetLastInputInfo(info: *mut LastInputInfo) -> i32;
    }
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetTickCount() -> u32;
    }
    let mut info = LastInputInfo {
        size: std::mem::size_of::<LastInputInfo>() as u32,
        time: 0,
    };
    // SAFETY: GetLastInputInfo writes into our stack struct, whose `size` field is set as it requires.
    if unsafe { GetLastInputInfo(&mut info) } == 0 {
        return None;
    }
    // SAFETY: no arguments. Both counts are 32-bit milliseconds that wrap after 49.7 days, so subtract wrapping.
    let now = unsafe { GetTickCount() };
    Some(u64::from(now.wrapping_sub(info.time)) / 1000)
}

#[cfg(not(windows))]
fn idle_seconds() -> Option<u64> {
    // ponytail: macOS CGEventSourceSecondsSinceLastEventType and Linux logind IdleHint are not wired yet.
    None
}

/// What the OS says about the battery.
#[derive(Debug, Clone, Copy, Default)]
struct Battery {
    on_battery: bool,
    pct: Option<u8>,
    saver: bool,
}

/// `SYSTEM_POWER_STATUS.SystemStatusFlag`: 1 while battery saver is on (Windows 10 and later; Windows 11's energy
/// saver sets it too, also on mains power).
#[cfg(windows)]
const BATTERY_SAVER_ON: u8 = 1;

#[cfg(windows)]
fn battery_state() -> Battery {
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
        return Battery::default();
    }
    Battery {
        on_battery: status.ac_line_status == 0,
        pct: (status.battery_life_percent <= 100).then_some(status.battery_life_percent),
        saver: status.system_status_flag == BATTERY_SAVER_ON,
    }
}

#[cfg(not(windows))]
fn battery_state() -> Battery {
    // ponytail: Linux/macOS full IOKit/UPower wiring later (macOS Low Power Mode, power-profiles-daemon's
    // power-saver). Offline desktop = AC, saver off.
    Battery::default()
}

/// `NL_NETWORK_CONNECTIVITY_HINT`.
#[cfg(windows)]
#[repr(C)]
struct ConnectivityHint {
    connectivity_level: u32,
    connectivity_cost: u32,
    approaching_data_limit: u8,
    over_data_limit: u8,
    roaming: u8,
}

/// What Windows says about the connection (iphlpapi, Windows 10 2004 and later). None: it does not say.
#[cfg(windows)]
fn connectivity() -> Option<ConnectivityHint> {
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
    (err == 0).then_some(hint)
}

#[cfg(windows)]
fn is_metered() -> bool {
    // Fixed/Variable = metered.
    const COST_FIXED: u32 = 2;
    const COST_VARIABLE: u32 = 3;
    connectivity().is_some_and(|hint| {
        hint.connectivity_cost == COST_FIXED
            || hint.connectivity_cost == COST_VARIABLE
            || hint.over_data_limit != 0
            || hint.roaming != 0
    })
}

#[cfg(not(windows))]
fn is_metered() -> bool {
    // ponytail: macOS NWPath / Linux NetworkManager Metered not wired yet.
    false
}

/// Whether the computer has no network at all. A network without a way to the internet (a hotel page, a router
/// with its cable out) does not count: a source can be on the same network.
#[cfg(windows)]
pub fn offline() -> bool {
    /// `NetworkConnectivityLevelHintNone`.
    const LEVEL_NONE: u32 = 1;
    connectivity().is_some_and(|hint| hint.connectivity_level == LEVEL_NONE)
}

#[cfg(not(windows))]
pub fn offline() -> bool {
    // ponytail: only Windows is asked (see `is_metered`); elsewhere a round without a network counts its failures.
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    fn signals(on_battery: bool, metered: bool, idle_secs: Option<u64>) -> Signals {
        Signals {
            on_battery,
            metered,
            game: false,
            idle_secs,
            week: Speed::Full,
        }
    }

    fn applied(power: &Power, on_battery: bool, metered: bool) -> AppliedPower {
        decide(
            power,
            &BandwidthRules::default(),
            signals(on_battery, metered, None),
        )
        .applied
    }

    #[test]
    fn pause_wins_over_throttle() {
        let settings = Power {
            on_battery: PowerAction::Throttle,
            on_metered: PowerAction::Pause,
            throttle_pct: 30,
            resume_on_power: true,
        };
        assert_eq!(applied(&settings, true, true), AppliedPower::Pause);
        assert_eq!(applied(&settings, true, false), AppliedPower::Throttle);
        assert_eq!(applied(&settings, false, false), AppliedPower::None);
    }

    #[test]
    fn none_when_plugged_and_unmetered() {
        let settings = Power::default();
        assert_eq!(applied(&settings, false, false), AppliedPower::None);
    }

    #[cfg(windows)]
    #[test]
    fn windows_reports_idle_time() {
        // Less than the uptime: the tick count and the last input share one clock.
        let secs = idle_seconds().expect("GetLastInputInfo answers in a desktop session");
        assert!(secs < 60 * 60 * 24 * 50, "{secs} s");
    }

    #[test]
    fn the_loop_rests_until_the_clock_has_news_and_asks_what_nobody_says() {
        let mut found = status(&Settings::fresh());
        let rules = BandwidthRules::default();
        let now = 1_000_000;
        let mut rests_for = |hour: Option<i64>, skipped: Option<i64>| {
            found.week_until = hour.map(|ms| now + ms);
            found.week_skipped_until = skipped.map(|ms| now + ms);
            rests(&found, &rules, now)
        };
        assert_eq!(rests_for(None, None), Some(crate::engine::RESTS));
        assert_eq!(rests_for(Some(10_000), None), Some(Duration::from_secs(10)));
        // *Full speed* ends before the hour does.
        assert_eq!(
            rests_for(Some(10_000), Some(4_000)),
            Some(Duration::from_secs(4))
        );
        assert_eq!(rests_for(Some(-5), None), Some(Duration::ZERO));
        // Far away: the loop looks before it all the same.
        assert_eq!(rests_for(Some(3_600_000), None), Some(crate::engine::RESTS));

        let asks = [
            BandwidthRules {
                gaming_mode: GamingMode::On,
                ..rules
            },
            BandwidthRules {
                gaming_mode: GamingMode::Auto,
                ..rules
            },
            BandwidthRules {
                idle_only: true,
                ..rules
            },
        ];
        for rules in asks {
            assert_eq!(rests(&found, &rules, now), None, "{rules:?}");
        }
    }

    #[cfg(windows)]
    #[test]
    fn windows_says_what_the_battery_and_the_network_are() {
        use std::ffi::c_void;
        use std::sync::atomic::{AtomicU32, Ordering};

        use windows::Win32::Networking::WinSock::NL_NETWORK_CONNECTIVITY_HINT;

        static BATTERY: AtomicU32 = AtomicU32::new(0);
        static NETWORK: AtomicU32 = AtomicU32::new(0);
        unsafe extern "system" fn battery(_: *const c_void, _: u32, _: *const c_void) -> u32 {
            BATTERY.fetch_add(1, Ordering::Relaxed);
            0
        }
        unsafe extern "system" fn network(_: *const c_void, _: NL_NETWORK_CONNECTIVITY_HINT) {
            NETWORK.fetch_add(1, Ordering::Relaxed);
        }
        assert!(windows_only::watch_battery(battery));
        assert!(windows_only::watch_network(network));
        // Both say at once what is the case now, which shows that what they say later arrives too.
        let told = |count: &AtomicU32, times: u32| {
            (0..200).any(|_| {
                let told = count.load(Ordering::Relaxed) >= times;
                if !told {
                    std::thread::sleep(Duration::from_millis(25));
                }
                told
            })
        };
        // The power source, the charge and battery saver.
        assert!(told(&BATTERY, 3), "{BATTERY:?}");
        assert!(told(&NETWORK, 1));
    }

    #[test]
    fn gaming_mode_slows_by_default_and_can_pause() {
        let power = Power::default();
        let mut rules = BandwidthRules {
            gaming_mode: GamingMode::On,
            ..BandwidthRules::default()
        };
        let slow = decide(&power, &rules, signals(false, false, None));
        assert_eq!(slow.applied, AppliedPower::None);
        assert_eq!(slow.cap_kbps, Some(1024));
        assert_eq!(slow.reason, Some(PowerReason::Gaming));

        rules.gaming_action = GamingAction::Pause;
        let paused = decide(&power, &rules, signals(false, false, None));
        assert_eq!(paused.applied, AppliedPower::Pause);
        assert_eq!(paused.cap_kbps, None);
        assert!(paused.resume, "gaming mode resumes when it ends");

        rules.gaming_mode = GamingMode::Off;
        assert_eq!(
            decide(&power, &rules, signals(false, false, None)),
            Decision {
                gaming: false,
                applied: AppliedPower::None,
                reason: None,
                cap_kbps: None,
                cap_up_kbps: None,
                resume: true
            }
        );
    }

    #[test]
    fn auto_follows_the_game() {
        let rules = BandwidthRules {
            gaming_mode: GamingMode::Auto,
            ..BandwidthRules::default()
        };
        let at = |game| {
            let signals = Signals {
                game,
                ..Signals::default()
            };
            decide(&Power::default(), &rules, signals)
        };
        assert_eq!((at(false).gaming, at(false).cap_kbps), (false, None));
        assert_eq!((at(true).gaming, at(true).cap_kbps), (true, Some(1024)));
        assert_eq!(at(true).reason, Some(PowerReason::Gaming));
    }

    #[test]
    fn idle_only_waits_for_the_set_minutes_without_input() {
        let power = Power::default();
        let rules = BandwidthRules {
            idle_only: true,
            idle_after_min: 5,
            ..BandwidthRules::default()
        };
        let busy = decide(&power, &rules, signals(false, false, Some(299)));
        assert_eq!(busy.applied, AppliedPower::Pause);
        assert_eq!(busy.reason, Some(PowerReason::Away));
        let away = decide(&power, &rules, signals(false, false, Some(300)));
        assert_eq!(away.applied, AppliedPower::None);
        assert_eq!(away.reason, None);
        // No idle reading: nothing is paused for it.
        let unknown = decide(&power, &rules, signals(false, false, None));
        assert_eq!(unknown.applied, AppliedPower::None);
    }

    #[test]
    fn the_hour_slows_or_pauses_and_what_is_stricter_counts() {
        let rules = BandwidthRules {
            slow_down_kbps: 3000,
            slow_up_kbps: 200,
            ..BandwidthRules::default()
        };
        let at = |rules: &BandwidthRules, week, metered| {
            let signals = Signals {
                week,
                metered,
                ..Signals::default()
            };
            let power = Power {
                on_metered: PowerAction::Pause,
                resume_on_power: false,
                ..Power::default()
            };
            decide(&power, rules, signals)
        };
        let slow = at(&rules, Speed::Slow, false);
        assert_eq!(
            (slow.applied, slow.reason),
            (AppliedPower::None, Some(PowerReason::Week))
        );
        assert_eq!((slow.cap_kbps, slow.cap_up_kbps), (Some(3000), Some(200)));

        // The game allows less down, and the hour less up.
        let gaming = BandwidthRules {
            gaming_mode: GamingMode::On,
            ..rules
        };
        let both = at(&gaming, Speed::Slow, false);
        assert_eq!((both.cap_kbps, both.cap_up_kbps), (Some(1024), Some(200)));
        assert_eq!(both.reason, Some(PowerReason::Gaming));
        // Paused is stricter than slow, whoever says it.
        let paused = at(&gaming, Speed::Paused, false);
        assert_eq!(paused.applied, AppliedPower::Pause);
        assert_eq!(paused.reason, Some(PowerReason::Week));
        assert!(paused.resume, "the hour ends by itself");
        let metered = at(&rules, Speed::Slow, true);
        assert_eq!(metered.applied, AppliedPower::Pause);
        assert_eq!(metered.reason, Some(PowerReason::Metered));
        assert!(!metered.resume);
        assert_eq!(at(&rules, Speed::Full, false).cap_kbps, None);
    }

    #[test]
    fn full_speed_for_an_hour_skips_only_the_week() {
        let mut settings = Settings::fresh();
        settings.power = Power {
            on_battery: PowerAction::None,
            on_metered: PowerAction::None,
            ..Power::default()
        };
        settings
            .bandwidth
            .insert("week".into(), "p".repeat(336).into());
        let paused = status(&settings);
        assert_eq!(paused.applied, AppliedPower::Pause);
        assert_eq!(
            (paused.week, paused.week_until),
            (Some(Speed::Paused), None)
        );

        let until = now_ms() + 60_000;
        settings.bandwidth.insert(
            "override".into(),
            serde_json::json!({ "kind": "full", "until": until }),
        );
        let skipped = status(&settings);
        assert_eq!(skipped.applied, AppliedPower::None);
        assert_eq!(skipped.week_skipped_until, Some(until));
        assert_eq!(skipped.week, Some(Speed::Paused), "what it goes back to");
        settings
            .bandwidth
            .insert("gamingMode".into(), serde_json::json!("on"));
        assert_eq!(status(&settings).cap_kbps, Some(1024));

        // Over, or switched off.
        settings.bandwidth["override"]["until"] = (now_ms() - 1).into();
        assert_eq!(status(&settings).applied, AppliedPower::Pause);
        settings
            .bandwidth
            .insert("scheduleEnabled".into(), false.into());
        let off = status(&settings);
        assert_eq!((off.applied, off.week), (AppliedPower::None, None));
    }

    #[test]
    fn a_metered_pause_keeps_resume_on_power_and_names_gaming_first() {
        let power = Power {
            on_metered: PowerAction::Pause,
            resume_on_power: false,
            ..Power::default()
        };
        let rules = BandwidthRules {
            gaming_mode: GamingMode::On,
            ..BandwidthRules::default()
        };
        let decision = decide(&power, &rules, signals(false, true, None));
        assert_eq!(decision.applied, AppliedPower::Pause);
        assert_eq!(decision.reason, Some(PowerReason::Metered));
        assert!(!decision.resume);
        assert!(decision.gaming, "on, though the network is named");

        let paused_gaming = BandwidthRules {
            gaming_action: GamingAction::Pause,
            ..rules
        };
        let both = decide(&power, &paused_gaming, signals(false, true, None));
        assert_eq!(both.reason, Some(PowerReason::Gaming));
        assert!(!both.resume, "the metered pause still waits for the user");
    }
}
