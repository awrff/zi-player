use serde::{Deserialize, Serialize};
use std::{
    fs::{self, File},
    io::{self, Read, Write},
    path::{Component, Path, PathBuf},
    sync::{Arc, Mutex, RwLock},
    time::{Duration, Instant},
};
use tauri::{ipc::Channel, AppHandle, Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

const DIRS: [&str; 2] = ["audio", "covers"];
const LEGACY_CUSTOM_FOLDER: &str = "ZI Player Cache";
const STAGE_PREFIX: &str = ".zi-cache-migration-";
const OWNER_FILE: &str = ".zi-cache-migration-owner";

pub type MediaRoot = Arc<RwLock<PathBuf>>;

pub struct Cache {
    pub root: MediaRoot,
    pub writes: Arc<tokio::sync::RwLock<()>>,
    migration: Arc<tokio::sync::Mutex<()>>,
    pub default_root: PathBuf,
    config: PathBuf,
    warning: Mutex<Option<String>>,
}

#[derive(Deserialize, Serialize)]
struct Record {
    current: PathBuf,
    pending: Option<Migration>,
}

#[derive(Clone, Deserialize, Serialize)]
struct Migration {
    source: PathBuf,
    target: PathBuf,
    stage: PathBuf,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CacheSettings {
    directory: PathBuf,
    default_directory: PathBuf,
    warning: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(
    tag = "stage",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum CacheProgress {
    Preparing,
    Copying { copied_bytes: u64, total_bytes: u64 },
    Switching,
}

impl Cache {
    pub fn new(default_root: PathBuf, config: PathBuf) -> io::Result<Self> {
        fs::create_dir_all(&default_root)?;
        let mut record = load_record(&config, &default_root)?;
        let warning = recover(&config, &mut record)
            .err()
            .map(|err| error_text(&err));
        Ok(Self {
            root: Arc::new(RwLock::new(record.current)),
            writes: Arc::new(tokio::sync::RwLock::new(())),
            migration: Arc::new(tokio::sync::Mutex::new(())),
            default_root,
            config,
            warning: Mutex::new(warning),
        })
    }

    pub fn directory(&self, kind: &str) -> io::Result<PathBuf> {
        managed_dir(&self.root.read().unwrap(), kind)
    }

    fn settings(&self) -> CacheSettings {
        CacheSettings {
            directory: self.root.read().unwrap().clone(),
            default_directory: self.default_root.clone(),
            warning: self.warning.lock().unwrap().clone(),
        }
    }

    fn migrate(
        &self,
        target: PathBuf,
        progress: impl Fn(CacheProgress),
    ) -> Result<CacheSettings, String> {
        let mut record =
            load_record(&self.config, &self.default_root).map_err(|err| error_text(&err))?;
        recover(&self.config, &mut record).map_err(|err| error_text(&err))?;
        *self.warning.lock().unwrap() = None;
        let result = self.copy_and_switch(&mut record, target, progress);
        let warning = recover(&self.config, &mut record)
            .err()
            .map(|err| error_text(&err));
        *self.warning.lock().unwrap() = warning.clone();
        if let Err(err) = result {
            let message = error_text(&err);
            return Err(match warning {
                Some(warning) => format!("{message}；{warning}"),
                None => message,
            });
        }
        Ok(self.settings())
    }

    fn copy_and_switch(
        &self,
        record: &mut Record,
        target: PathBuf,
        progress: impl Fn(CacheProgress),
    ) -> io::Result<()> {
        if same_path(&record.current, &target) {
            return Ok(());
        }
        let source = record.current.clone();
        validate_target(&source, &target, &self.default_root)?;
        let entries = inventory(&source)?;
        let total_bytes = entries.iter().filter_map(|(_, size)| *size).sum();

        if target == self.default_root {
            fs::create_dir_all(&target)?;
        }
        let temporary = tempfile::Builder::new()
            .prefix(STAGE_PREFIX)
            .tempdir_in(&target)?;
        let job = Migration {
            source,
            target,
            stage: temporary.path().to_path_buf(),
        };
        record.pending = Some(job.clone());
        if let Err(err) = save_record(&self.config, record) {
            record.pending = None;
            return Err(err);
        }
        let _ = temporary.keep();

        progress(CacheProgress::Copying {
            copied_bytes: 0,
            total_bytes,
        });
        let mut copied_bytes = 0;
        let mut last_update = Instant::now();
        let mut buffer = vec![0; 256 * 1024];
        for (relative, size) in entries {
            let destination = job.stage.join(&relative);
            if let Some(size) = size {
                let source = job.source.join(&relative);
                regular_metadata(&source)?;
                let mut input = File::open(source)?;
                let mut output = File::create(destination)?;
                let mut written = 0;
                loop {
                    let count = input.read(&mut buffer)?;
                    if count == 0 {
                        break;
                    }
                    output.write_all(&buffer[..count])?;
                    written += count as u64;
                    copied_bytes += count as u64;
                    if last_update.elapsed() >= Duration::from_millis(80) {
                        progress(CacheProgress::Copying {
                            copied_bytes,
                            total_bytes,
                        });
                        last_update = Instant::now();
                    }
                }
                if written != size {
                    return Err(invalid("复制期间缓存文件大小发生变化"));
                }
                output.sync_all()?;
            } else {
                fs::create_dir(destination)?;
            }
        }
        progress(CacheProgress::Copying {
            copied_bytes,
            total_bytes,
        });
        progress(CacheProgress::Switching);
        for kind in DIRS {
            let staging = job.stage.join(kind);
            let destination = job.target.join(kind);
            fs::write(staging.join(OWNER_FILE), owner(&job))?;
            require_absent(&destination)?;
            fs::rename(staging, destination)?;
        }
        let committed = Record {
            current: job.target,
            pending: record.pending.clone(),
        };
        save_record(&self.config, &committed)?;
        *self.root.write().unwrap() = committed.current.clone();
        *record = committed;
        Ok(())
    }
}

fn invalid(message: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidInput, message)
}

fn error_text(err: &io::Error) -> String {
    match err.kind() {
        io::ErrorKind::PermissionDenied => format!("没有权限访问缓存目录：{err}"),
        io::ErrorKind::StorageFull => format!("磁盘空间不足：{err}"),
        _ => format!("缓存目录操作失败：{err}"),
    }
}

fn load_record(path: &Path, default_root: &Path) -> io::Result<Record> {
    match fs::read(path) {
        Ok(bytes) => Ok(serde_json::from_slice(&bytes)?),
        Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(Record {
            current: default_root.to_path_buf(),
            pending: None,
        }),
        Err(err) => Err(err),
    }
}

pub(crate) fn atomic_write(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let parent = path.parent().ok_or_else(|| invalid("无法定位配置目录"))?;
    fs::create_dir_all(parent)?;
    let mut file = tempfile::NamedTempFile::new_in(parent)?;
    file.write_all(bytes)?;
    file.as_file().sync_all()?;
    file.persist(path)?;
    #[cfg(unix)]
    let _ = File::open(parent).and_then(|dir| dir.sync_all());
    Ok(())
}

fn save_record(path: &Path, record: &Record) -> io::Result<()> {
    atomic_write(path, &serde_json::to_vec(record)?)
}

fn real_metadata(path: &Path) -> io::Result<fs::Metadata> {
    let metadata = fs::symlink_metadata(path)?;
    #[cfg(windows)]
    let reparse = {
        use std::os::windows::fs::MetadataExt;
        metadata.file_attributes() & 0x400 != 0
    };
    #[cfg(not(windows))]
    let reparse = false;
    if reparse || metadata.file_type().is_symlink() {
        return Err(invalid("缓存目录包含符号链接或重定向项"));
    }
    Ok(metadata)
}

fn regular_metadata(path: &Path) -> io::Result<fs::Metadata> {
    let metadata = real_metadata(path)?;
    if !metadata.is_file() {
        return Err(invalid("缓存包含不受支持的文件类型"));
    }
    Ok(metadata)
}

fn optional_directory(path: &Path) -> io::Result<bool> {
    match real_metadata(path) {
        Ok(metadata) if metadata.is_dir() => Ok(true),
        Ok(_) => Err(invalid("缓存目录被同名文件占用")),
        Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(false),
        Err(err) => Err(err),
    }
}

fn require_absent(path: &Path) -> io::Result<()> {
    if optional_directory(path)? {
        return Err(invalid(
            "目标目录已有 audio 或 covers 文件夹，请选择其他目录",
        ));
    }
    Ok(())
}

fn same_path(left: &Path, right: &Path) -> bool {
    left == right || matches!((left.canonicalize(), right.canonicalize()), (Ok(a), Ok(b)) if a == b)
}

fn available_path(path: &Path) -> io::Result<PathBuf> {
    if optional_directory(path)? {
        return path.canonicalize();
    }
    let parent = path.parent().ok_or_else(|| invalid("无法定位所选目录"))?;
    Ok(parent
        .canonicalize()?
        .join(path.file_name().ok_or_else(|| invalid("缓存目录无效"))?))
}

fn validate_target(source: &Path, target: &Path, default: &Path) -> io::Result<()> {
    if !optional_directory(source)? {
        return Err(invalid("无法找到当前缓存目录，请检查磁盘连接"));
    }
    if let Some(parent) = target.parent() {
        optional_directory(parent)?;
    }
    if target != default && !optional_directory(target)? {
        return Err(invalid("所选目录已不存在，请重新选择"));
    }
    let source = source.canonicalize()?;
    let target_path = available_path(target)?;
    let default = available_path(default)?;
    // A previous version used a wrapper directory. Its parent can take over
    // because the old and new audio/covers trees are siblings.
    let moving_out_of_legacy_folder = source == target_path.join(LEGACY_CUSTOM_FOLDER);
    if target_path.starts_with(&source)
        || (source.starts_with(&target_path) && !moving_out_of_legacy_folder)
        || (target_path != default
            && (target_path.starts_with(&default) || default.starts_with(&target_path)))
    {
        return Err(invalid("新旧缓存目录不能相互包含，也不能与默认目录重叠"));
    }
    for kind in DIRS {
        require_absent(&target.join(kind))?;
    }
    Ok(())
}

fn managed_dir(root: &Path, kind: &str) -> io::Result<PathBuf> {
    optional_directory(root)?;
    let dir = root.join(kind);
    optional_directory(&dir)?;
    Ok(dir)
}

fn inventory(root: &Path) -> io::Result<Vec<(PathBuf, Option<u64>)>> {
    let mut entries = Vec::new();
    for kind in DIRS {
        let dir = managed_dir(root, kind)?;
        let relative = PathBuf::from(kind);
        entries.push((relative.clone(), None));
        if optional_directory(&dir)? {
            inventory_children(&dir, &relative, &mut entries)?;
        }
    }
    Ok(entries)
}

fn inventory_children(
    dir: &Path,
    relative: &Path,
    entries: &mut Vec<(PathBuf, Option<u64>)>,
) -> io::Result<()> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        let relative = relative.join(entry.file_name());
        let meta = real_metadata(&path)?;
        if meta.is_dir() {
            entries.push((relative.clone(), None));
            inventory_children(&path, &relative, entries)?;
        } else if meta.is_file() && entry.file_name() != OWNER_FILE {
            entries.push((relative, Some(meta.len())));
        } else {
            return Err(invalid("缓存包含不受支持的文件"));
        }
    }
    Ok(())
}

fn owner(job: &Migration) -> &str {
    job.stage
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("")
}

fn recover(config: &Path, record: &mut Record) -> io::Result<()> {
    let Some(job) = &record.pending else {
        return Ok(());
    };
    if job.stage.parent() != Some(&job.target) || !owner(job).starts_with(STAGE_PREFIX) {
        return Err(invalid("缓存迁移记录无效"));
    }
    optional_directory(&job.target)?;
    optional_directory(&job.source)?;
    let committed = record.current == job.target;
    if committed {
        for kind in DIRS {
            if !optional_directory(&job.target.join(kind))? {
                return Err(invalid("无法读取新的缓存目录，旧缓存已保留"));
            }
        }
    }
    for kind in DIRS {
        let destination = job.target.join(kind);
        if optional_directory(&destination)? {
            let marker = destination.join(OWNER_FILE);
            match regular_metadata(&marker) {
                Ok(_) if fs::read_to_string(&marker)? == owner(job) => {
                    if committed {
                        fs::remove_file(marker)?;
                    } else {
                        fs::remove_dir_all(destination)?;
                    }
                }
                Ok(_) => {}
                Err(err) if err.kind() == io::ErrorKind::NotFound => {}
                Err(err) => return Err(err),
            }
        }
        if committed {
            let original = job.source.join(kind);
            if optional_directory(&original)? {
                fs::remove_dir_all(original)?;
            }
        }
    }
    if optional_directory(&job.stage)? {
        fs::remove_dir_all(&job.stage)?;
    }
    save_record(
        config,
        &Record {
            current: record.current.clone(),
            pending: None,
        },
    )?;
    record.pending = None;
    Ok(())
}

fn require_main(window: &WebviewWindow) -> Result<(), String> {
    if window.label() == "main" {
        Ok(())
    } else {
        Err("请在主窗口打开设置".into())
    }
}

#[tauri::command]
pub fn cache_settings(window: WebviewWindow) -> Result<CacheSettings, String> {
    require_main(&window)?;
    Ok(window.state::<Cache>().settings())
}

#[tauri::command]
pub async fn open_cache_directory(window: WebviewWindow) -> Result<(), String> {
    require_main(&window)?;
    let directory = window.state::<Cache>().root.read().unwrap().clone();
    tauri::async_runtime::spawn_blocking(move || {
        if !optional_directory(&directory).map_err(|err| error_text(&err))? {
            return Err("当前缓存目录不存在，请检查磁盘连接".into());
        }
        open::that(directory).map_err(|err| format!("无法打开缓存目录：{err}"))
    })
    .await
    .map_err(|err| err.to_string())?
}

#[tauri::command]
pub async fn pick_cache_directory(window: WebviewWindow) -> Result<Option<PathBuf>, String> {
    require_main(&window)?;
    let settings = window.state::<Cache>().settings();
    let (send, receive) = tokio::sync::oneshot::channel();
    window
        .dialog()
        .file()
        .set_parent(&window)
        .set_directory(&settings.directory)
        .set_title("选择缓存的存放位置")
        .pick_folder(move |path| {
            let _ = send.send(path);
        });
    receive
        .await
        .map_err(|err| err.to_string())?
        .map(|path| path.into_path().map_err(|err| err.to_string()))
        .transpose()
}

#[tauri::command]
pub async fn migrate_cache(
    window: WebviewWindow,
    directory: Option<PathBuf>,
    progress: Channel<CacheProgress>,
) -> Result<CacheSettings, String> {
    require_main(&window)?;
    let state = window.state::<Cache>();
    let running = state
        .migration
        .clone()
        .try_lock_owned()
        .map_err(|_| "缓存迁移正在进行")?;
    let target = match directory {
        Some(path)
            if path.is_absolute()
                && !path.components().any(|part| part == Component::ParentDir) =>
        {
            path
        }
        Some(_) => return Err("请选择有效的文件夹".into()),
        None => state.default_root.clone(),
    };
    let writes = state.writes.clone();
    let app: AppHandle = window.app_handle().clone();
    let _ = progress.send(CacheProgress::Preparing);
    let exclusive = writes.write_owned().await;
    tauri::async_runtime::spawn_blocking(move || {
        let (_running, _exclusive) = (running, exclusive);
        app.state::<Cache>().migrate(target, |state| {
            let _ = progress.send(state);
        })
    })
    .await
    .map_err(|err| err.to_string())?
}

pub fn audio_name(default: &Path, reference: &str) -> Option<String> {
    let name = if let Some(name) = reference.strip_prefix("cache:audio/") {
        name
    } else {
        Path::new(reference)
            .strip_prefix(default.join("audio"))
            .ok()?
            .to_str()?
    };
    safe_name(name).then(|| name.to_owned())
}

pub fn safe_name(name: &str) -> bool {
    !name.is_empty()
        && name != "."
        && name != ".."
        && !name.contains(['/', '\\', ':', '\0'])
        && !name.ends_with(['.', ' '])
}

pub fn open_media(root: &Path, kind: &str, name: &str) -> io::Result<File> {
    if !safe_name(name) {
        return Err(invalid("缓存文件名无效"));
    }
    let file = managed_dir(root, kind)?.join(name);
    regular_metadata(&file)?;
    File::open(file)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    fn fixture() -> (tempfile::TempDir, Cache, PathBuf) {
        let sandbox = tempfile::tempdir().unwrap();
        let root = sandbox.path().join("default");
        let target = sandbox.path().join("selected");
        let cache = Cache::new(root.clone(), sandbox.path().join("config/cache.json")).unwrap();
        fs::create_dir(&target).unwrap();
        fs::create_dir_all(root.join("audio/nested/empty")).unwrap();
        fs::create_dir(root.join("covers")).unwrap();
        fs::write(root.join("audio/song.ogg"), b"sound").unwrap();
        fs::write(root.join("audio/nested/unfinished.part"), b"partial").unwrap();
        fs::write(root.join("covers/song.webp"), b"image").unwrap();
        fs::write(root.join("settings.json"), b"settings").unwrap();
        (sandbox, cache, target)
    }

    #[test]
    fn migration_round_trips_files_and_active_root_without_moving_app_data() {
        let (_sandbox, cache, target) = fixture();
        let original = cache.default_root.clone();
        fs::write(target.join("personal.txt"), b"keep").unwrap();
        let progress = RefCell::new(Vec::new());
        let state = cache
            .migrate(target.clone(), |event| {
                assert_eq!(*cache.root.read().unwrap(), original);
                progress.borrow_mut().push(event);
            })
            .unwrap();
        assert_eq!(state.directory, target);
        assert!(state.warning.is_none());
        assert_eq!(fs::read(target.join("audio/song.ogg")).unwrap(), b"sound");
        assert_eq!(
            fs::read(target.join("audio/nested/unfinished.part")).unwrap(),
            b"partial"
        );
        assert!(target.join("audio/nested/empty").is_dir());
        assert_eq!(fs::read(target.join("covers/song.webp")).unwrap(), b"image");
        assert_eq!(fs::read(target.join("personal.txt")).unwrap(), b"keep");
        assert!(!target.join(LEGACY_CUSTOM_FOLDER).exists());
        assert!(!original.join("audio").exists());
        assert_eq!(
            fs::read(original.join("settings.json")).unwrap(),
            b"settings"
        );
        assert!(matches!(
            progress.borrow().as_slice(),
            [
                CacheProgress::Copying {
                    copied_bytes: 0,
                    total_bytes: 17
                },
                ..,
                CacheProgress::Copying {
                    copied_bytes: 17,
                    total_bytes: 17
                },
                CacheProgress::Switching,
            ]
        ));
        let reopened = Cache::new(original.clone(), cache.config.clone()).unwrap();
        assert_eq!(reopened.settings().directory, target);
        assert_eq!(
            reopened
                .migrate(original.clone(), |_| {})
                .unwrap()
                .directory,
            original
        );
        assert_eq!(
            fs::read(original.join("covers/song.webp")).unwrap(),
            b"image"
        );
    }

    #[test]
    fn rejects_conflicts_and_nested_paths_and_treats_same_directory_as_noop() {
        let (_sandbox, cache, target) = fixture();
        fs::create_dir_all(target.join("covers")).unwrap();
        fs::write(target.join("covers/keep.webp"), b"existing").unwrap();
        assert!(cache.migrate(target.clone(), |_| {}).is_err());
        let nested = cache.default_root.join("audio/nested");
        assert!(cache.migrate(nested, |_| {}).is_err());
        let missing = target.join("missing");
        assert!(cache.migrate(missing.clone(), |_| {}).is_err());
        assert!(!missing.exists());
        assert!(cache
            .migrate(cache.default_root.clone(), |_| panic!(
                "no migration expected"
            ))
            .is_ok());
        assert_eq!(
            fs::read(target.join("covers/keep.webp")).unwrap(),
            b"existing"
        );
        assert_eq!(
            fs::read(cache.default_root.join("audio/song.ogg")).unwrap(),
            b"sound"
        );
    }

    #[test]
    fn can_move_from_an_existing_legacy_cache_into_its_selected_parent() {
        let (_sandbox, cache, target) = fixture();
        let legacy = target.join(LEGACY_CUSTOM_FOLDER);
        fs::create_dir(&legacy).unwrap();
        cache.migrate(legacy.clone(), |_| {}).unwrap();
        fs::write(legacy.join("keep.txt"), b"keep").unwrap();

        let reopened = Cache::new(cache.default_root.clone(), cache.config.clone()).unwrap();
        assert_eq!(reopened.settings().directory, legacy);
        assert_eq!(
            reopened.migrate(target.clone(), |_| {}).unwrap().directory,
            target
        );
        assert_eq!(fs::read(target.join("audio/song.ogg")).unwrap(), b"sound");
        assert_eq!(fs::read(target.join("covers/song.webp")).unwrap(), b"image");
        assert!(!legacy.join("audio").exists());
        assert_eq!(fs::read(legacy.join("keep.txt")).unwrap(), b"keep");
    }

    #[test]
    fn failed_publish_removes_only_its_own_output() {
        let (_sandbox, cache, target) = fixture();
        let result = cache.migrate(target.clone(), |event| {
            if matches!(event, CacheProgress::Switching) {
                fs::create_dir(target.join("covers")).unwrap();
                fs::write(target.join("covers/keep.webp"), b"existing").unwrap();
            }
        });
        assert!(result.is_err());
        assert_eq!(cache.settings().directory, cache.default_root);
        assert!(!target.join("audio").exists());
        assert_eq!(
            fs::read(target.join("covers/keep.webp")).unwrap(),
            b"existing"
        );
        assert!(cache.default_root.join("audio/song.ogg").is_file());
        assert!(load_record(&cache.config, &cache.default_root)
            .unwrap()
            .pending
            .is_none());
    }

    #[test]
    fn startup_rolls_back_interrupted_publish() {
        let (_sandbox, cache, target) = fixture();
        let job = Migration {
            source: cache.default_root.clone(),
            stage: target.join(format!("{STAGE_PREFIX}recovery")),
            target: target.clone(),
        };
        fs::create_dir_all(job.stage.join("covers")).unwrap();
        fs::create_dir(target.join("audio")).unwrap();
        fs::write(target.join("audio").join(OWNER_FILE), owner(&job)).unwrap();
        save_record(
            &cache.config,
            &Record {
                current: job.source.clone(),
                pending: Some(job.clone()),
            },
        )
        .unwrap();
        let reopened = Cache::new(job.source.clone(), cache.config.clone()).unwrap();
        assert_eq!(reopened.settings().directory, job.source);
        assert!(reopened.settings().warning.is_none());
        assert!(job.source.join("audio/song.ogg").is_file());
        assert!(!target.join("audio").exists());
        assert!(!job.stage.exists());
    }

    #[cfg(windows)]
    #[test]
    fn retries_cleanup_after_windows_releases_a_locked_old_file() {
        use std::os::windows::fs::OpenOptionsExt;
        let (_sandbox, cache, target) = fixture();
        let old = cache.default_root.join("audio/song.ogg");
        let locked = fs::OpenOptions::new()
            .read(true)
            .share_mode(1)
            .open(&old)
            .unwrap();
        let result = cache.migrate(target.clone(), |_| {}).unwrap();
        assert_eq!(result.directory, target);
        assert!(result.warning.is_some());
        assert!(old.is_file());
        drop(locked);
        let reopened = Cache::new(cache.default_root.clone(), cache.config.clone()).unwrap();
        assert_eq!(reopened.settings().directory, target);
        assert!(reopened.settings().warning.is_none());
        assert!(!old.exists());
        assert!(target.join("audio/song.ogg").is_file());
    }

    #[cfg(unix)]
    #[test]
    fn rejects_symlinks_in_the_source_cache() {
        let (sandbox, cache, target) = fixture();
        let outside = sandbox.path().join("outside");
        fs::write(&outside, b"keep").unwrap();
        std::os::unix::fs::symlink(&outside, cache.default_root.join("audio/link.ogg")).unwrap();
        assert!(cache.migrate(target, |_| {}).is_err());
        assert_eq!(fs::read(outside).unwrap(), b"keep");
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn can_copy_between_different_linux_filesystems() {
        use std::os::unix::fs::MetadataExt;
        let (_sandbox, cache, _) = fixture();
        let Ok(other_filesystem) = tempfile::tempdir_in("/dev/shm") else {
            return;
        };
        let source = fs::metadata(&cache.default_root).unwrap();
        let destination = fs::metadata(other_filesystem.path()).unwrap();
        if source.dev() == destination.dev() {
            return;
        }
        let target = other_filesystem.path().to_path_buf();
        let result = cache.migrate(target.clone(), |_| {}).unwrap();
        assert_eq!(result.directory, target);
        assert!(result.warning.is_none());
        assert_eq!(fs::read(target.join("audio/song.ogg")).unwrap(), b"sound");
        assert!(!cache.default_root.join("audio").exists());
    }

    #[test]
    fn media_names_accept_legacy_and_new_references_and_reject_other_paths() {
        let root = Path::new("default");
        let legacy = root.join("audio/song.ogg");
        assert_eq!(
            audio_name(root, legacy.to_str().unwrap()).as_deref(),
            Some("song.ogg")
        );
        assert_eq!(
            audio_name(root, "cache:audio/song.ogg").as_deref(),
            Some("song.ogg")
        );
        for path in [
            "outside/audio/song.ogg",
            "cache:audio/../song.ogg",
            "cache:audio/file:stream",
        ] {
            assert!(audio_name(root, path).is_none());
        }
        assert!(error_text(&io::ErrorKind::StorageFull.into()).contains("磁盘空间不足"));
    }
}
