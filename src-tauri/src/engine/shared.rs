//! Sharing from the library (D-76): a torrent reads its bytes from the renamed file, wherever filing put it.
//!
//! librqbit asks a storage factory for the files of each torrent. This one answers with the library's files for a
//! torrent that was filed, and with librqbit's own storage for every other one.

use std::any::TypeId;
use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Weak};

use anyhow::{Context, bail, ensure};
use librqbit::storage::filesystem::FilesystemStorageFactory;
use librqbit::storage::{BoxStorageFactory, StorageFactory, StorageFactoryExt, TorrentStorage};
use librqbit::{ManagedTorrentShared, TorrentMetadata};
use parking_lot::{Mutex, RwLock};

use crate::db::Db;
use crate::error::IpcError;

/// Torrent file index → library file.
type Placed = HashMap<usize, PathBuf>;
/// The same files, open, and where each was opened.
type Open = RwLock<HashMap<usize, (PathBuf, Arc<File>)>>;

/// Where the files of filed torrents are, by infohash. A copy of what `files` says: librqbit cannot wait for the
/// database while it opens a torrent.
#[derive(Clone, Default)]
pub struct SharedFiles(Arc<Inner>);

#[derive(Default)]
struct Inner {
    placed: RwLock<HashMap<String, Arc<Placed>>>,
    /// The torrents of the session that read from the library.
    live: Mutex<Vec<(String, Weak<Open>)>>,
}

impl SharedFiles {
    /// Reads the table again. Called after anything that files, moves or forgets a file. A torrent that fetches a lost
    /// file again (F60), or one more of its files, is not in it: that is a download like any other, and it leaves the
    /// library alone.
    pub async fn load(&self, db: &Db) -> Result<(), IpcError> {
        let rows: Vec<(String, i64, String)> = sqlx::query_as(
            "SELECT lower(t.infohash), tf.index_in_torrent, f.path \
             FROM (SELECT torrent_file_id, id AS file_id FROM files WHERE torrent_file_id IS NOT NULL \
                   UNION SELECT torrent_file_id, file_id FROM shared_files) held JOIN files f ON f.id = held.file_id \
             JOIN torrent_files tf ON tf.id = held.torrent_file_id JOIN torrents t ON t.id = tf.torrent_id \
             WHERE f.missing_at IS NULL AND NOT (t.state IN ('downloading', 'queued', 'paused') AND EXISTS ( \
                 SELECT 1 FROM torrent_files own JOIN files known ON known.torrent_file_id = own.id \
                 WHERE own.torrent_id = t.id AND own.selected = (known.missing_at IS NOT NULL)))",
        )
        .fetch_all(&db.reader)
        .await?;
        let mut next: HashMap<String, Placed> = HashMap::new();
        for (infohash, index, path) in rows {
            next.entry(infohash)
                .or_default()
                .insert(index as usize, PathBuf::from(path));
        }
        *self.0.placed.write() = next.into_iter().map(|(k, v)| (k, Arc::new(v))).collect();
        self.follow();
        Ok(())
    }

    /// A torrent that is running goes on from where its files are now. The old ones are let go: on another drive, one
    /// that was deleted takes its space until nobody has it open.
    fn follow(&self) {
        let mut live = self.0.live.lock();
        live.retain(|(_, open)| open.strong_count() > 0);
        for (infohash, open) in live.iter() {
            let (Some(placed), Some(open)) = (self.of(infohash), open.upgrade()) else {
                continue;
            };
            for (index, path) in placed.iter() {
                let same = |held: &HashMap<usize, (PathBuf, Arc<File>)>| {
                    held.get(index).is_none_or(|(at, _)| at == path)
                };
                if same(&open.read()) {
                    continue;
                }
                match File::open(path) {
                    Ok(file) => {
                        open.write().insert(*index, (path.clone(), Arc::new(file)));
                    }
                    // The open one still reads.
                    Err(e) => {
                        tracing::warn!(path = %path.display(), error = %e, "a shared file did not open where it is now");
                    }
                }
            }
        }
    }

    /// True when the torrent's files are in the library.
    pub fn holds(&self, infohash: &str) -> bool {
        self.0
            .placed
            .read()
            .contains_key(&infohash.to_ascii_lowercase())
    }

    /// The files of a filed torrent that are here, by index.
    pub fn here(&self, infohash: &str) -> Option<HashSet<usize>> {
        Some(self.of(infohash)?.keys().copied().collect())
    }

    fn of(&self, infohash: &str) -> Option<Arc<Placed>> {
        let placed = self.0.placed.read();
        placed.get(&infohash.to_ascii_lowercase()).cloned()
    }

    pub fn storage(&self) -> BoxStorageFactory {
        LibraryFactory(self.clone()).boxed()
    }
}

struct LibraryFactory(SharedFiles);

impl StorageFactory for LibraryFactory {
    type Storage = Box<dyn TorrentStorage>;

    fn create(
        &self,
        shared: &ManagedTorrentShared,
        metadata: &TorrentMetadata,
    ) -> anyhow::Result<Self::Storage> {
        let own = FilesystemStorageFactory::default().create(shared, metadata)?;
        let infohash = shared.info_hash.as_string();
        Ok(match self.0.of(&infohash) {
            Some(placed) => {
                let open = Arc::new(Open::default());
                let live = (infohash, Arc::downgrade(&open));
                self.0.0.live.lock().push(live);
                Box::new(LibraryStorage {
                    placed,
                    open,
                    rest: Box::new(own),
                })
            }
            None => Box::new(own),
        })
    }

    /// The JSON session refuses to remember a torrent with any other storage. What it saves is the output folder,
    /// and this factory is there again when it reads that back.
    fn is_type_id(&self, type_id: TypeId) -> bool {
        type_id == TypeId::of::<FilesystemStorageFactory>()
    }

    fn clone_box(&self) -> BoxStorageFactory {
        self.0.storage()
    }
}

/// `rest` keeps what the library does not have: a file the user left out shares its first and last piece with its
/// neighbours, and those pieces are whole only with a few bytes of it.
struct LibraryStorage {
    placed: Arc<Placed>,
    open: Arc<Open>,
    rest: Box<dyn TorrentStorage>,
}

impl LibraryStorage {
    fn file(&self, index: usize) -> Option<Arc<File>> {
        self.open.read().get(&index).map(|(_, file)| file.clone())
    }
}

impl TorrentStorage for LibraryStorage {
    fn init(
        &mut self,
        shared: &ManagedTorrentShared,
        metadata: &TorrentMetadata,
    ) -> anyhow::Result<()> {
        for (index, path) in self.placed.iter() {
            let info = metadata.file_infos.get(*index).context("no such file")?;
            let file = File::open(path).with_context(|| format!("opening {path:?}"))?;
            ensure!(file.metadata()?.len() == info.len, "{path:?} was changed");
            let held = (path.clone(), Arc::new(file));
            self.open.write().insert(*index, held);
        }
        self.rest.init(shared, metadata)
    }

    fn pread_exact(&self, file_id: usize, offset: u64, buf: &mut [u8]) -> anyhow::Result<()> {
        match self.file(file_id) {
            Some(file) => read_at(&file, offset, buf),
            None => self.rest.pread_exact(file_id, offset, buf),
        }
    }

    /// A library file is never written. A piece that also covers a neighbour arrives whole, so the same bytes are
    /// fine; different ones mean the file was changed, and the torrent stops here.
    fn pwrite_all(&self, file_id: usize, offset: u64, buf: &[u8]) -> anyhow::Result<()> {
        let Some(file) = self.file(file_id) else {
            return self.rest.pwrite_all(file_id, offset, buf);
        };
        let mut have = vec![0; buf.len()];
        read_at(&file, offset, &mut have)?;
        if have != buf {
            bail!("a library file is not what the torrent expects");
        }
        Ok(())
    }

    fn ensure_file_length(&self, file_id: usize, length: u64) -> anyhow::Result<()> {
        match self.file(file_id) {
            Some(file) => {
                ensure!(file.metadata()?.len() == length, "the file was changed");
                Ok(())
            }
            None => self.rest.ensure_file_length(file_id, length),
        }
    }

    /// Only the leftovers: deleting a torrent never deletes from the library here.
    fn remove_file(&self, file_id: usize, filename: &Path) -> anyhow::Result<()> {
        self.rest.remove_file(file_id, filename)
    }

    fn remove_directory_if_empty(&self, path: &Path) -> anyhow::Result<()> {
        self.rest.remove_directory_if_empty(path)
    }

    fn take(&self) -> anyhow::Result<Box<dyn TorrentStorage>> {
        Ok(Box::new(Self {
            placed: Arc::clone(&self.placed),
            open: self.open.clone(),
            rest: self.rest.take()?,
        }))
    }
}

#[cfg(windows)]
fn read_at(file: &File, mut offset: u64, mut buf: &mut [u8]) -> anyhow::Result<()> {
    use std::os::windows::fs::FileExt;
    while !buf.is_empty() {
        let n = file.seek_read(buf, offset)?;
        ensure!(n > 0, "the file ends too early");
        offset += n as u64;
        buf = &mut buf[n..];
    }
    Ok(())
}

#[cfg(unix)]
fn read_at(file: &File, offset: u64, buf: &mut [u8]) -> anyhow::Result<()> {
    use std::os::unix::fs::FileExt;
    Ok(file.read_exact_at(buf, offset)?)
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use librqbit::spawn_utils::BlockingSpawner;
    use librqbit::{
        AddTorrent, AddTorrentOptions, CreateTorrentOptions, ListenerOptions, ManagedTorrent,
        Session, SessionOptions, SessionPersistenceConfig, create_torrent,
    };

    use super::*;

    const WAIT: Duration = Duration::from_secs(20);

    struct Rig {
        dir: tempfile::TempDir,
        shared: SharedFiles,
        torrent: Vec<u8>,
        infohash: String,
    }

    fn bytes(seed: u32, len: u32) -> Vec<u8> {
        (0..len)
            .map(|n| (n.wrapping_mul(seed) % 251) as u8)
            .collect()
    }

    /// Three files that share pieces. The first two are in the library under other names, and the third was not wanted.
    async fn rig() -> Rig {
        let dir = tempfile::tempdir().unwrap();
        let made = dir.path().join("made");
        std::fs::create_dir_all(&made).unwrap();
        for (name, seed, len) in [
            ("1.mkv", 7, 3_000_001),
            ("2.mkv", 11, 2_500_003),
            ("3.mkv", 13, 5_000_000),
        ] {
            std::fs::write(made.join(name), bytes(seed, len)).unwrap();
        }
        let torrent = create_torrent(
            &made,
            CreateTorrentOptions::default(),
            &BlockingSpawner::new(1),
        )
        .await
        .unwrap();
        let mut placed = Placed::new();
        let library = dir.path().join("library");
        std::fs::create_dir_all(&library).unwrap();
        for (index, file) in torrent.meta.info.data.files.iter().flatten().enumerate() {
            let name = String::from_utf8(file.path[0].0.to_vec()).unwrap();
            if name != "3.mkv" {
                let path = library.join(format!("Show - {name}"));
                std::fs::copy(made.join(&name), &path).unwrap();
                placed.insert(index, path);
            }
        }
        let infohash = torrent.info_hash().as_string();
        let shared = SharedFiles::default();
        shared
            .0
            .placed
            .write()
            .insert(infohash.clone(), Arc::new(placed));
        Rig {
            shared,
            infohash,
            torrent: torrent.as_bytes().unwrap().to_vec(),
            dir,
        }
    }

    impl Rig {
        fn wanted(&self) -> Vec<usize> {
            let mut wanted: Vec<usize> = self
                .shared
                .of(&self.infohash)
                .unwrap()
                .keys()
                .copied()
                .collect();
            wanted.sort_unstable();
            wanted
        }

        async fn session(&self, name: &str, shares: bool) -> Arc<Session> {
            let opts = SessionOptions {
                dht: None,
                disable_local_service_discovery: true,
                fastresume: true,
                persistence: Some(SessionPersistenceConfig::Json {
                    folder: Some(self.dir.path().join(format!("{name}-session"))),
                }),
                default_storage_factory: shares.then(|| self.shared.storage()),
                listen: Some(ListenerOptions {
                    listen_addr: ([127, 0, 0, 1], 0).into(),
                    ..Default::default()
                }),
                ..Default::default()
            };
            Session::new_with_opts(self.dir.path().join(name), opts)
                .await
                .unwrap()
        }

        async fn add(
            &self,
            session: &Arc<Session>,
            folder: &str,
            from: Option<&Arc<Session>>,
        ) -> anyhow::Result<Arc<ManagedTorrent>> {
            let peers =
                from.map(|seed| vec![([127, 0, 0, 1], seed.listen_addr().unwrap().port()).into()]);
            session
                .add_torrent(
                    AddTorrent::from_bytes(self.torrent.clone()),
                    Some(AddTorrentOptions {
                        overwrite: true,
                        output_folder: Some(
                            self.dir.path().join(folder).to_string_lossy().into_owned(),
                        ),
                        only_files: Some(self.wanted()),
                        initial_peers: peers,
                        ..Default::default()
                    }),
                )
                .await?
                .into_handle()
                .context("no handle")
        }
    }

    /// *Share* on a file no torrent brought: a second client gets the same bytes from the torrent made of it.
    #[tokio::test(flavor = "multi_thread")]
    async fn a_torrent_made_from_a_library_file_reaches_a_second_client() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("Frieren - S01E01.mkv");
        std::fs::write(&file, bytes(7, 3_000_001)).unwrap();
        let made = CreateTorrentOptions::default();
        let torrent = create_torrent(&file, made, &BlockingSpawner::new(1))
            .await
            .unwrap();
        let rig = Rig {
            shared: SharedFiles::default(),
            infohash: torrent.info_hash().as_string(),
            torrent: torrent.as_bytes().unwrap().to_vec(),
            dir,
        };
        let placed = Placed::from([(0, file.clone())]);
        rig.shared
            .0
            .placed
            .write()
            .insert(rig.infohash.clone(), Arc::new(placed));

        let seed = rig.session("seed", true).await;
        let given = rig.add(&seed, "rest", None).await.unwrap();
        tokio::time::timeout(WAIT, given.wait_until_initialized())
            .await
            .unwrap()
            .unwrap();
        assert!(given.stats().finished);
        let other = rig.session("get", false).await;
        let got = rig.add(&other, "got", Some(&seed)).await.unwrap();
        tokio::time::timeout(WAIT, got.wait_until_completed())
            .await
            .unwrap()
            .unwrap();
        let copy = std::fs::read(rig.dir.path().join("got/Frieren - S01E01.mkv")).unwrap();
        assert!(copy == std::fs::read(&file).unwrap());
    }

    /// The whole of D-76 (c): a torrent with a file left out is shared from renamed library files, before and after a
    /// restart, while a player has one open.
    #[tokio::test(flavor = "multi_thread")]
    async fn renamed_library_files_are_shared_even_when_one_was_left_out() {
        let rig = rig().await;
        // What the download left behind: the bits of the third file its neighbour's last piece needs.
        let rest = rig.dir.path().join("rest");
        std::fs::create_dir_all(&rest).unwrap();
        std::fs::copy(rig.dir.path().join("made/3.mkv"), rest.join("3.mkv")).unwrap();
        let _player = File::open(
            rig.shared
                .of(&rig.infohash)
                .unwrap()
                .values()
                .next()
                .unwrap(),
        )
        .unwrap();

        let first = rig.session("seed", true).await;
        let handle = rig.add(&first, "rest", None).await.unwrap();
        tokio::time::timeout(WAIT, handle.wait_until_initialized())
            .await
            .unwrap()
            .unwrap();
        assert!(handle.stats().finished);
        drop(handle);
        first.stop().await;

        let seed = rig.session("seed", true).await;
        let handle = seed
            .with_torrents(|all| all.map(|(_, one)| Arc::clone(one)).next())
            .unwrap();
        tokio::time::timeout(WAIT, handle.wait_until_initialized())
            .await
            .unwrap()
            .unwrap();
        assert!(handle.stats().finished, "the restart lost it");

        let other = rig.session("get", false).await;
        let got = rig.add(&other, "got", Some(&seed)).await.unwrap();
        tokio::time::timeout(WAIT, got.wait_until_completed())
            .await
            .unwrap()
            .unwrap();
        for name in ["1.mkv", "2.mkv"] {
            let copy = std::fs::read(rig.dir.path().join("got").join(name)).unwrap();
            assert!(
                copy == std::fs::read(rig.dir.path().join("made").join(name)).unwrap(),
                "{name}"
            );
        }
    }

    /// The library moves to another folder while a torrent shares from it.
    #[tokio::test(flavor = "multi_thread")]
    async fn sharing_goes_on_from_where_the_files_are_now() {
        let rig = rig().await;
        let rest = rig.dir.path().join("rest");
        std::fs::create_dir_all(&rest).unwrap();
        std::fs::copy(rig.dir.path().join("made/3.mkv"), rest.join("3.mkv")).unwrap();
        let seed = rig.session("seed", true).await;
        let handle = rig.add(&seed, "rest", None).await.unwrap();
        tokio::time::timeout(WAIT, handle.wait_until_initialized())
            .await
            .unwrap()
            .unwrap();
        assert!(handle.stats().finished);
        let there = rig.dir.path().join("elsewhere");
        std::fs::create_dir_all(&there).unwrap();
        let mut moved = Placed::new();
        for (index, path) in rig.shared.of(&rig.infohash).unwrap().iter() {
            let to = there.join(path.file_name().unwrap());
            std::fs::copy(path, &to).unwrap();
            moved.insert(*index, to);
        }
        let next = HashMap::from([(rig.infohash.clone(), Arc::new(moved))]);
        *rig.shared.0.placed.write() = next;
        rig.shared.follow();
        // Nobody holds the old ones.
        for (_, open) in rig.shared.0.live.lock().iter() {
            let open = open.upgrade().unwrap();
            let open = open.read();
            assert_eq!(open.len(), 2);
            assert!(open.values().all(|(path, _)| path.starts_with(&there)));
        }
        std::fs::remove_dir_all(rig.dir.path().join("library")).unwrap();
        assert!(!rig.dir.path().join("library").exists());

        let other = rig.session("get", false).await;
        let got = rig.add(&other, "got", Some(&seed)).await.unwrap();
        tokio::time::timeout(WAIT, got.wait_until_completed())
            .await
            .unwrap()
            .unwrap();
        let copy = std::fs::read(rig.dir.path().join("got/1.mkv")).unwrap();
        assert!(copy == std::fs::read(rig.dir.path().join("made/1.mkv")).unwrap());
    }

    /// *All of it*: files from different places, one of them empty of anything in common with the others, reach a second
    /// client in the folders of the link. Both sides read the note that spares the second reading.
    #[tokio::test(flavor = "multi_thread")]
    async fn a_link_for_a_whole_series_reaches_a_second_client() {
        let dir = tempfile::tempdir().unwrap();
        let mut entries = Vec::new();
        for (name, inside, seed, len) in [
            ("a/E01.mkv", "Season 01/E01.mkv", 7, 3_000_001),
            ("a/E01.ass", "Season 01/E01.ass", 5, 1_200),
            ("elsewhere/x é.mkv", "x é.mkv", 11, 4_194_304),
        ] {
            let path = dir.path().join(name);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(&path, bytes(seed, len)).unwrap();
            entries.push(super::super::whole::Part {
                path,
                inside: inside.split('/').map(String::from).collect(),
            });
        }
        let go = std::sync::atomic::AtomicBool::new(false);
        let made = super::super::whole::make("Frieren", &entries, &go, |_, _| {}).unwrap();
        let placed: Placed = entries
            .iter()
            .map(|entry| entry.path.clone())
            .enumerate()
            .collect();
        let shared = SharedFiles::default();
        shared
            .0
            .placed
            .write()
            .insert(made.infohash.clone(), Arc::new(placed));
        let rig = Rig {
            shared,
            infohash: made.infohash,
            torrent: made.torrent,
            dir,
        };
        let seed = rig.session("seed", true).await;
        let given = rig.add(&seed, "rest", None).await.unwrap();
        tokio::time::timeout(WAIT, given.wait_until_initialized())
            .await
            .unwrap()
            .unwrap();
        assert!(given.stats().finished);
        assert_eq!(given.info_hash().as_string(), rig.infohash);
        let other = rig.session("get", false).await;
        let got = rig.add(&other, "got", Some(&seed)).await.unwrap();
        tokio::time::timeout(WAIT, got.wait_until_completed())
            .await
            .unwrap()
            .unwrap();
        for entry in &entries {
            let copy = rig.dir.path().join("got").join(entry.inside.join("/"));
            assert!(std::fs::read(copy).unwrap() == std::fs::read(&entry.path).unwrap());
        }
    }

    /// *Get it back* (F60): a torrent that was finished and left the session fetches one file again. The others stay as
    /// they are, even the ones that share a piece with it.
    #[tokio::test(flavor = "multi_thread")]
    async fn one_file_of_a_finished_torrent_can_be_fetched_again() {
        let rig = rig().await;
        let seed = rig.session("seed", true).await;
        std::fs::create_dir_all(rig.dir.path().join("rest")).unwrap();
        std::fs::copy(
            rig.dir.path().join("made/3.mkv"),
            rig.dir.path().join("rest/3.mkv"),
        )
        .unwrap();
        let given = rig.add(&seed, "rest", None).await.unwrap();
        tokio::time::timeout(WAIT, given.wait_until_initialized())
            .await
            .unwrap()
            .unwrap();

        let other = rig.session("get", false).await;
        let first = rig.add(&other, "first", Some(&seed)).await.unwrap();
        tokio::time::timeout(WAIT, first.wait_until_completed())
            .await
            .unwrap()
            .unwrap();
        let id = first.id();
        drop(first);
        other.delete(id.into(), false).await.unwrap();

        let lost = rig.wanted()[0];
        let again = other
            .add_torrent(
                AddTorrent::from_bytes(rig.torrent.clone()),
                Some(AddTorrentOptions {
                    overwrite: true,
                    output_folder: Some(
                        rig.dir.path().join("again").to_string_lossy().into_owned(),
                    ),
                    only_files: Some(vec![lost]),
                    initial_peers: Some(vec![
                        ([127, 0, 0, 1], seed.listen_addr().unwrap().port()).into(),
                    ]),
                    ..Default::default()
                }),
            )
            .await
            .unwrap()
            .into_handle()
            .unwrap();
        tokio::time::timeout(WAIT, again.wait_until_completed())
            .await
            .unwrap()
            .unwrap();
        let stats = again.stats();
        let library = rig.shared.of(&rig.infohash).unwrap()[&lost].clone();
        let whole = std::fs::read(library).unwrap();
        let name = ["1.mkv", "2.mkv"]
            .into_iter()
            .find(|name| std::fs::read(rig.dir.path().join("made").join(name)).unwrap() == whole)
            .unwrap();
        assert!(std::fs::read(rig.dir.path().join("again").join(name)).unwrap() == whole);
        // The file, and what its first and last piece hold of its neighbours.
        let two_pieces = 2 * 2 * 1024 * 1024;
        assert!(stats.total_bytes <= whole.len() as u64 + two_pieces);
    }

    /// A changed or missing file ends the share. It is never repaired: that would write into the library.
    #[tokio::test(flavor = "multi_thread")]
    async fn a_changed_library_file_is_not_shared_and_not_touched() {
        let rig = rig().await;
        let path = rig.shared.of(&rig.infohash).unwrap()[&rig.wanted()[0]].clone();
        std::fs::write(&path, b"shorter").unwrap();
        let session = rig.session("seed", true).await;
        let failed = match rig.add(&session, "rest", None).await {
            Err(_) => true,
            Ok(handle) => tokio::time::timeout(WAIT, handle.wait_until_initialized())
                .await
                .unwrap()
                .is_err(),
        };
        assert!(failed);
        assert_eq!(std::fs::read(&path).unwrap(), b"shorter");
    }
}
