# Patched crates

Copies of two crates by Igor Katson (Apache-2.0), used through `[patch.crates-io]` in `src-tauri/Cargo.toml`.
They exist because upstream cannot bind torrent sockets to a network adapter on Windows.
Every change is marked `Enten:`.

| Crate | Change |
|---|---|
| `librqbit-dualstack-sockets` 0.7.0 | `BindDevice` works on Windows: sockets are pinned to the adapter by index (`IP_UNICAST_IF`) and bound to its address. |
| `librqbit` 9.1.0 | The HTTP tracker client binds to the adapter's address on Windows. |

Examples, web UI and test resources were left out, so the crates' own tests do not all build here.
Enten's tests in `src/engine/live.rs` cover the change.

Updating librqbit: copy the new sources here and apply the `Enten:` changes again. A version that does not
match makes Cargo ignore the patch with a warning, and traffic is then **not** pinned: the
`a_bound_session_cannot_leave_its_adapter` test fails in that case. Delete this folder once upstream
supports binding on Windows.
