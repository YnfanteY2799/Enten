//! Whether the graphics that draw the video are part of the processor. Those get the smallest Anime4K preset at most.

/// Graphics of their own have at least this much memory. ponytail: an integrated chip given more in the BIOS counts as
/// one of its own; the frames it drops then bring the preset down.
#[cfg(windows)]
const OWN_MEMORY: usize = 1 << 30;

#[cfg(windows)]
pub(super) fn is_integrated() -> bool {
    use windows::Win32::Graphics::Dxgi::{CreateDXGIFactory1, IDXGIFactory1};
    // SAFETY: plain questions to DXGI. The first adapter is the one mpv draws with.
    let memory = unsafe {
        CreateDXGIFactory1::<IDXGIFactory1>()
            .and_then(|factory| factory.EnumAdapters1(0))
            .and_then(|adapter| adapter.GetDesc1())
            .map(|about| about.DedicatedVideoMemory)
    };
    memory.is_ok_and(|memory| memory < OWN_MEMORY)
}

#[cfg(not(windows))]
pub(super) fn is_integrated() -> bool {
    true
}
