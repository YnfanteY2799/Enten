//! Picture in picture (F123): Enten's own window, small, without its frame and over the others, until it is put back.

use tauri::{AppHandle, LogicalSize, Monitor, PhysicalPosition, PhysicalSize, WebviewWindow};

use super::on_window;
use crate::error::IpcError;

/// Its longer side, before the scale of the screen.
const LONG: f64 = 480.0;
const SMALLEST: LogicalSize<f64> = LogicalSize::new(240.0, 135.0);
/// Between it and the corner of the screen.
const GAP: i32 = 24;

/// How the window was.
#[derive(Debug, Clone, Copy)]
pub(super) struct Before {
    position: PhysicalPosition<i32>,
    size: PhysicalSize<u32>,
    maximized: bool,
}

fn failed(e: impl std::fmt::Display) -> IpcError {
    IpcError::new("player_failed", format!("the window did not change: {e}"))
}

/// As the picture is, whatever its shape.
fn size_of(width: f64, height: f64, scale: f64) -> PhysicalSize<u32> {
    let shape = if width > 0.0 && height > 0.0 {
        (width / height).clamp(0.5, 3.0)
    } else {
        16.0 / 9.0
    };
    let (width, height) = if shape >= 1.0 {
        (LONG, LONG / shape)
    } else {
        (LONG * shape, LONG)
    };
    LogicalSize::new(width, height).to_physical(scale)
}

/// In the corner at the bottom right, above the task bar.
fn corner(
    area: (PhysicalPosition<i32>, PhysicalSize<u32>),
    size: PhysicalSize<u32>,
) -> PhysicalPosition<i32> {
    let ((x, y), (width, height)) = (area.0.into(), area.1.into());
    let (x, y, width, height): (i32, i32, i32, i32) = (x, y, width, height);
    PhysicalPosition::new(
        (x + width - size.width as i32 - GAP).max(x),
        (y + height - size.height as i32 - GAP).max(y),
    )
}

pub(super) async fn open(app: &AppHandle, picture: (f64, f64)) -> Result<Before, IpcError> {
    on_window(app, move |window| {
        let monitor = window.current_monitor().map_err(failed)?;
        window.set_fullscreen(false).map_err(failed)?;
        let maximized = window.is_maximized().map_err(failed)?;
        if maximized {
            window.unmaximize().map_err(failed)?;
        }
        let before = Before {
            position: window.outer_position().map_err(failed)?,
            size: window.inner_size().map_err(failed)?,
            maximized,
        };
        if let Err(e) = shrink(window, monitor.as_ref(), picture) {
            put_back(window, before);
            return Err(failed(e));
        }
        Ok(before)
    })
    .await?
}

fn shrink(
    window: &WebviewWindow,
    monitor: Option<&Monitor>,
    (width, height): (f64, f64),
) -> tauri::Result<()> {
    let size = size_of(width, height, window.scale_factor()?);
    window.set_decorations(false)?;
    window.set_min_size(Some(SMALLEST))?;
    window.set_size(size)?;
    if let Some(monitor) = monitor {
        let area = monitor.work_area();
        window.set_position(corner((area.position, area.size), size))?;
    }
    window.set_always_on_top(true)
}

/// Every step is tried, whatever became of the one before it.
fn put_back(window: &WebviewWindow, before: Before) {
    let steps = [
        window.set_always_on_top(false),
        window.set_min_size(None::<LogicalSize<f64>>),
        window.set_decorations(true),
        window.set_size(before.size),
        window.set_position(before.position),
        if before.maximized {
            window.maximize()
        } else {
            Ok(())
        },
    ];
    for e in steps.into_iter().filter_map(Result::err) {
        tracing::warn!(error = %e, "putting the window back after picture in picture failed");
    }
}

pub(super) async fn close(app: &AppHandle, before: Before) -> Result<(), IpcError> {
    on_window(app, move |window| put_back(window, before)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_has_the_shape_of_the_picture_and_stays_on_the_screen() {
        assert_eq!(size_of(1920.0, 1080.0, 1.0), PhysicalSize::new(480, 270));
        assert_eq!(size_of(1080.0, 1920.0, 1.0), PhysicalSize::new(270, 480));
        assert_eq!(size_of(1920.0, 1080.0, 2.0), PhysicalSize::new(960, 540));
        // Before the picture is known, and one that is far too wide.
        assert_eq!(size_of(0.0, 0.0, 1.0), PhysicalSize::new(480, 270));
        assert_eq!(size_of(9000.0, 100.0, 1.0), PhysicalSize::new(480, 160));

        let screen = (
            PhysicalPosition::new(2560, 0),
            PhysicalSize::new(2560, 1392),
        );
        assert_eq!(
            corner(screen, PhysicalSize::new(480, 270)),
            PhysicalPosition::new(4616, 1098)
        );
        assert_eq!(
            corner(screen, PhysicalSize::new(4000, 2000)),
            PhysicalPosition::new(2560, 0)
        );
    }
}
