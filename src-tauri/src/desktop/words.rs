//! What the tray says, in the two languages of Enten (F23).
//!
//! Why here and not in `locales/`: those files belong to the page, and the tray is there while the page sleeps, and
//! before there is one. The Spanish follows `locales/es.json` word for word where the page says the same thing.

use crate::engine::GuardSays;

/// The words of one language.
pub struct Words {
    pub idle: &'static str,
    /// After the count of what runs, for one and for more: "3.1 MB/s · 2 active".
    active: [&'static str; 2],
    pub pause_all: &'static str,
    pub resume_all: &'static str,
    pub airing_none: &'static str,
    pub when_done: &'static str,
    pub nothing: &'static str,
    pub sleep: &'static str,
    pub shut_down: &'static str,
    pub quit_enten: &'static str,
    gaming: &'static str,
    gaming_on: &'static str,
    pub off: &'static str,
    pub on: &'static str,
    pub auto: &'static str,
    pub open: &'static str,
    pub quit: &'static str,
    /// Off, holding, up, down.
    guard: [&'static str; 4],
    /// The notification of the first close to the tray.
    pub still_running: &'static str,
}

const EN: Words = Words {
    idle: "Idle",
    active: ["active", "active"],
    pause_all: "Pause all",
    resume_all: "Resume all",
    airing_none: "Airing today · none",
    when_done: "When downloads finish",
    nothing: "Nothing",
    sleep: "Sleep",
    shut_down: "Shut down",
    quit_enten: "Quit Enten",
    gaming: "Gaming mode",
    gaming_on: "Gaming mode · on",
    off: "Off",
    on: "On",
    auto: "Auto, while a game runs",
    open: "Open Enten",
    quit: "Quit",
    guard: [
        "VPN guard · off",
        "VPN guard · holding",
        "VPN guard · up",
        "VPN guard · down",
    ],
    still_running: "Still running in the tray. Quit from the tray menu when you want to exit.",
};

const ES: Words = Words {
    idle: "En reposo",
    active: ["activa", "activas"],
    pause_all: "Pausar todo",
    resume_all: "Reanudar todo",
    airing_none: "Se emite hoy · nada",
    when_done: "Al terminar las descargas",
    nothing: "Nada",
    sleep: "Dormir",
    shut_down: "Apagar",
    quit_enten: "Salir de Enten",
    gaming: "Modo juego",
    gaming_on: "Modo juego · activo",
    off: "No",
    on: "Sí",
    auto: "Auto, mientras corre un juego",
    open: "Abrir Enten",
    quit: "Salir",
    guard: [
        "Guardia VPN · desactivada",
        "Guardia VPN · reteniendo",
        "Guardia VPN · conectada",
        "Guardia VPN · caída",
    ],
    still_running: "Enten sigue en la bandeja. Elige Salir en el menú de la bandeja para cerrarlo del todo.",
};

/// The words of `settings.locale`. A language that is not here reads in English, as on the page.
pub fn of(locale: &str) -> &'static Words {
    if locale == "es" { &ES } else { &EN }
}

impl Words {
    /// The first row: what comes down now, or that nothing does.
    pub fn status(&self, active: usize, rate: &str) -> String {
        match active {
            0 => self.idle.to_owned(),
            1 => format!("{rate} · 1 {}", self.active[0]),
            many => format!("{rate} · {many} {}", self.active[1]),
        }
    }

    pub fn gaming(&self, on: bool) -> &'static str {
        if on { self.gaming_on } else { self.gaming }
    }

    pub fn guard(&self, says: GuardSays) -> &'static str {
        self.guard[says as usize]
    }
}
