import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { App as AntApp, Badge, Button, ConfigProvider, Input, Progress, Segmented, Tooltip } from "antd";
import { AppstoreOutlined, ArrowLeftOutlined, ArrowUpOutlined, PlusOutlined, SearchOutlined, SettingOutlined, UnorderedListOutlined } from "@ant-design/icons";
import { theme } from "@/styles/theme";
import { useVideoStore } from "@/store/videoStore";
import { invoke } from "@tauri-apps/api/core";
import { useFloatingPlayback } from "@/hooks/useFloatingPlayback";
import { usePlayer } from "@/hooks/usePlayer";
import { useClipboardWatch } from "@/hooks/useClipboardWatch";
import { useAppUpdater } from "@/hooks/useAppUpdater";
import { useTrackSelection } from "@/hooks/useTrackSelection";
import { useSettings } from "@/hooks/useSettings";
import { isPlayable } from "@/lib/importStatus";
import { nextPlaylistName, playlistCoverUrls, resolvePlaylistSongs } from "@/lib/playlist";
import { BatchActionBar } from "@/components/BatchActionBar";
import { Board } from "@/components/Board";
import { LibrarySidebar } from "@/components/LibrarySidebar";
import { PlayerBar } from "@/components/PlayerBar";
import { AddVideoModal } from "@/components/AddVideoModal";
import { FeedbackModal } from "@/components/FeedbackModal";
import { pingDaily } from "@/lib/telemetry";
import { ClipboardImportPrompt } from "@/components/ClipboardImportPrompt";
import { PlaylistCover } from "@/components/PlaylistCover";
import { PlaylistNameModal } from "@/components/PlaylistNameModal";
import { migrationStatus, SettingsPage } from "@/components/SettingsPage";
import { buildBatchTrackMenu } from "@/components/trackContextMenu";
import type { TrackSelectionView } from "@/components/trackSelection";
import { cancelImport, onImportFailed, resumeIncompleteImports, retryImport } from "@/lib/importer";
import { native } from "@/lib/native";
import { SIDECAR_GUIDANCE } from "@/lib/sidecarError";
import type { BoardViewMode, LibrarySelection, Playlist, VideoItem } from "@/types";
import "./styles/global.css";

function BoardApp() {
  const { message, modal } = AntApp.useApp();
  const items = useVideoStore((s) => s.items);
  const playlists = useVideoStore((s) => s.playlists);
  const selectedLibrary = useVideoStore((s) => s.selectedLibrary);
  const boardView = useVideoStore((s) => s.boardView);
  const currentId = useVideoStore((s) => s.currentId);
  const playing = useVideoStore((s) => s.playing);
  const removeVideo = useVideoStore((s) => s.removeVideo);
  const renameVideo = useVideoStore((s) => s.renameVideo);
  const createPlaylist = useVideoStore((s) => s.createPlaylist);
  const renamePlaylist = useVideoStore((s) => s.renamePlaylist);
  const deletePlaylist = useVideoStore((s) => s.deletePlaylist);
  const addManyToPlaylist = useVideoStore((s) => s.addManyToPlaylist);
  const removeFromPlaylist = useVideoStore((s) => s.removeFromPlaylist);
  const removeManyFromPlaylist = useVideoStore((s) => s.removeManyFromPlaylist);
  const removeManyVideos = useVideoStore((s) => s.removeManyVideos);
  const addToQueue = useVideoStore((s) => s.addToQueue);
  const moveInPlaylist = useVideoStore((s) => s.moveInPlaylist);
  const setSelectedLibrary = useVideoStore((s) => s.setSelectedLibrary);
  const setBoardView = useVideoStore((s) => s.setBoardView);

  const [playbackSource, setPlaybackSource] = useState<{ library: LibrarySelection } | { queue: true } | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [clipUrl, setClipUrl] = useState<string | null>(null);
  const [pageVisible, setPageVisible] = useState(() => document.visibilityState !== "hidden");
  const [query, setQuery] = useState("");
  const [nameModal, setNameModal] = useState<
    { mode: "create"; seedSongIds?: string[] } | { mode: "rename"; playlist: Playlist } | null
  >(null);

  const onError = useCallback((msg: string) => message.error(msg), [message]);
  const controls = usePlayer(onError);

  useEffect(() => {
    const onVisibilityChange = () => setPageVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, []);

  useEffect(() => {
    void native
      .checkSidecars()
      .then((missing) => {
        if (missing.length > 0) message.error(SIDECAR_GUIDANCE);
      })
      .catch(() => {
        // ponytail: browser / old builds without the command should stay quiet
      });
  }, [message]);

  useEffect(() => {
    resumeIncompleteImports();
  }, []);

  useEffect(() => onImportFailed((title, detail) => message.error(`「${title}」导入失败：${detail}`)), [message]);

  useEffect(() => {
    void pingDaily({
      storage: localStorage,
      version: __APP_VERSION__,
      ua: navigator.userAgent,
      dev: import.meta.env.DEV,
    }).catch(() => {});
  }, []);

  const settings = useSettings();
  const settingsHeading = useRef<HTMLHeadingElement>(null);
  const settingsButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (settings.open) settingsHeading.current?.focus();
  }, [settings.open]);
  useEffect(() => {
    if (!settings.clipboard) setClipUrl(null);
  }, [settings.clipboard]);
  const returnToLibrary = () => {
    settings.closeSettings();
    requestAnimationFrame(() => settingsButton.current?.focus());
  };
  useClipboardWatch(setClipUrl, settings.clipboard);
  const { update: availableUpdate, download: updateDownload, openDialog: openUpdateDialog } = useAppUpdater();

  const currentPlaylist = selectedLibrary === "all" ? null : (playlists.find((p) => p.id === selectedLibrary) ?? null);
  const resolvedSelection: LibrarySelection = currentPlaylist ? currentPlaylist.id : "all";
  const scopedItems = currentPlaylist ? resolvePlaylistSongs(currentPlaylist.songIds, items) : items;
  const q = query.trim().toLowerCase();
  const visibleItems = q
    ? scopedItems.filter((i) => i.title.toLowerCase().includes(q) || i.uploader.toLowerCase().includes(q))
    : scopedItems;
  const visibleIds = useMemo(() => visibleItems.map((item) => item.id), [visibleItems]);
  const selection = useTrackSelection(visibleIds);
  const selectedItems = useMemo(
    () => visibleItems.filter((item) => selection.selectedSet.has(item.id)),
    [visibleItems, selection.selectedSet],
  );

  useEffect(() => {
    selection.exit();
  }, [resolvedSelection]);

  useEffect(() => {
    selection.prune(items.map((item) => item.id));
  }, [items]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable=true]")) return;
      if (event.key === "Escape" && selection.managing) {
        selection.exit();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a" && visibleIds.length > 0) {
        event.preventDefault();
        selection.selectAllVisible();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const toastPlaylistAdd = (name: string, added: number, skipped: number) => {
    if (added === 0) {
      message.warning("已在该歌单中");
      return;
    }
    if (skipped === 0) {
      message.success(added === 1 ? `已添加到「${name}」` : `已添加 ${added} 首到「${name}」`);
      return;
    }
    message.success(`已添加 ${added} 首到「${name}」，${skipped} 首已在歌单中`);
  };

  const toastQueueAdd = (added: number, skipped: number) => {
    if (added === 0) {
      message.warning("已在播放队列中");
      return;
    }
    if (skipped === 0) {
      message.success(added === 1 ? "已加入播放队列" : `已加入播放队列（${added} 首）`);
      return;
    }
    message.success(`已加入播放队列 ${added} 首，${skipped} 首已在队列中`);
  };

  const handleAddToPlaylist = (item: VideoItem, playlistId: string) => {
    const playlist = playlists.find((p) => p.id === playlistId);
    const result = addManyToPlaylist(playlistId, [item.id]);
    toastPlaylistAdd(playlist?.name ?? "歌单", result.added, result.skipped);
  };

  const handleAddManyToPlaylist = (playlistId: string, songIds: string[]) => {
    const playlist = playlists.find((p) => p.id === playlistId);
    const result = addManyToPlaylist(playlistId, songIds);
    toastPlaylistAdd(playlist?.name ?? "歌单", result.added, result.skipped);
  };

  const handleAddToQueue = (songIds: string[]) => {
    const result = addToQueue(songIds);
    toastQueueAdd(result.added, result.skipped);
  };

  const handleNameSubmit = (name: string) => {
    if (!nameModal) return;
    if (nameModal.mode === "rename") {
      renamePlaylist(nameModal.playlist.id, name);
      setNameModal(null);
      return;
    }
    const created = createPlaylist(name);
    if (created && nameModal.seedSongIds?.length) {
      const result = addManyToPlaylist(created.id, nameModal.seedSongIds);
      toastPlaylistAdd(created.name, result.added, result.skipped);
    }
    setNameModal(null);
  };

  const deleteFromLibrary = (ids: string[]) => {
    if (ids.length === 0) return;
    for (const id of ids) cancelImport(id);
    if (currentId !== null && ids.includes(currentId)) controls.stop();
    if (ids.length === 1) removeVideo(ids[0]);
    else removeManyVideos(ids);
    // Deleting the library record is independent from best-effort disk cleanup.
    // A future orphan-cache maintenance feature can handle files locked here.
    for (const id of ids) void native.deleteSongCache(id).catch(() => {});
  };

  const confirmDeleteMany = (ids: string[]) => {
    if (ids.length === 0) return;
    modal.confirm({
      title: ids.length === 1 ? "删除这条记录？" : `删除 ${ids.length} 条记录？`,
      content: "会从资料库和所有歌单中移除，并删除已下载的音频和封面。",
      okText: "删除",
      cancelText: "取消",
      okButtonProps: { danger: true },
      onOk: () => deleteFromLibrary(ids),
    });
  };

  const playFromLibrary = (item: VideoItem) => {
    if (item.id !== currentId && isPlayable(item)) setPlaybackSource({ library: resolvedSelection });
    void controls.playFromList(item, scopedItems);
  };

  const fromQueue = playbackSource !== null && "queue" in playbackSource;
  const sourceId = playbackSource && "library" in playbackSource
    ? playbackSource.library : resolvedSelection;
  const sourcePlaylist = playlists.find((playlist) => playlist.id === sourceId);
  const floatingTracks = fromQueue || (sourceId !== "all" && !sourcePlaylist)
    ? controls.queue
    : sourcePlaylist ? resolvePlaylistSongs(sourcePlaylist.songIds, items) : items;
  useFloatingPlayback(native.isTauri, {
    currentId,
    title: controls.current?.title ?? "未播放",
    playing,
    preparing: controls.preparing,
    canPrev: controls.canPrev,
    canNext: controls.canNext,
    listName: fromQueue || (sourceId !== "all" && !sourcePlaylist) ? "播放队列" : sourcePlaylist?.name ?? "全部歌曲",
    tracks: floatingTracks.map((item) => ({ id: item.id, title: item.title, playable: isPlayable(item) })),
  }, (action) => {
    switch (action.type) {
      case "prev": void controls.playPrev(); break;
      case "next": void controls.playNext(); break;
      case "toggle":
        if (controls.current) void controls.toggle(controls.current);
        break;
      case "play": {
        const item = floatingTracks.find((entry) => entry.id === action.id);
        if (!item || !isPlayable(item)) break;
        if (item.id === currentId) {
          if (!playing) void controls.toggle(item);
        } else if (fromQueue || (sourceId !== "all" && !sourcePlaylist)) {
          void controls.playId(item.id);
        } else {
          setPlaybackSource({ library: sourceId });
          void controls.playFromList(item, floatingTracks);
        }
        break;
      }
    }
  });

  const handlePlaySelected = () => {
    if (selectedItems.some(isPlayable)) setPlaybackSource({ queue: true });
    void controls.playSelected(selectedItems).then((ok) => {
      if (!ok) message.warning("没有可播放的歌曲");
    });
  };

  const selectedIds = selectedItems.map((item) => item.id);
  const batchMenu = buildBatchTrackMenu({
    selectedCount: selectedItems.length,
    hasPlayable: selectedItems.some(isPlayable),
    playlists,
    currentPlaylistId: currentPlaylist?.id ?? null,
    onPlaySelected: handlePlaySelected,
    onAddToQueue: () => handleAddToQueue(selectedIds),
    onAddToPlaylist: (playlistId) => handleAddManyToPlaylist(playlistId, selectedIds),
    onCreatePlaylist: () => setNameModal({ mode: "create", seedSongIds: selectedIds }),
    onRemoveFromPlaylist: currentPlaylist
      ? () => {
          const removed = removeManyFromPlaylist(currentPlaylist.id, selectedIds);
          if (removed > 0) message.success(`已从歌单移除 ${removed} 首`);
        }
      : undefined,
    onDelete: () => confirmDeleteMany(selectedIds),
  });

  const selectionView: TrackSelectionView = {
    selecting: selection.managing,
    selectedIds: selection.selectedSet,
    batchMenu: selectedItems.length > 0 ? batchMenu : undefined,
    onSelectClick: (item, mods) => selection.onItemClick(item.id, mods),
    onSelectToggle: (item) => selection.toggle(item.id),
  };

  const confirmDeletePlaylist = (playlist: Playlist) => {
    modal.confirm({
      title: `删除歌单「${playlist.name}」？`,
      content: "歌曲仍会留在资料库里。",
      okText: "删除",
      cancelText: "取消",
      okButtonProps: { danger: true },
      onOk: () => deletePlaylist(playlist.id),
    });
  };

  return (
    <div className={pageVisible ? "app-shell" : "app-shell is-window-hidden"}>
      {settings.open ? (
        <header className="app-toolbar">
          <Button icon={<ArrowLeftOutlined />} onClick={returnToLibrary} aria-label="返回资料库" title="返回资料库" />
          <h1 className="app-title settings-title" tabIndex={-1} ref={settingsHeading}>设置</h1>
        </header>
      ) : <header className="app-toolbar">
        {availableUpdate && updateDownload ? (
          <span className="app-update-progress" data-testid="app-update" aria-label="更新">
            <Progress
              type="circle"
              size={32}
              percent={updateDownload.percent ?? 0}
              showInfo={updateDownload.percent != null}
              status="active"
            />
          </span>
        ) : availableUpdate ? (
          <Button
            type="primary"
            data-testid="app-update"
            aria-label="更新"
            title="更新"
            icon={<ArrowUpOutlined />}
            onClick={() => openUpdateDialog(availableUpdate)}
          />
        ) : null}
        <h1 className="app-title">
          ZI <span className="accent">Player</span>
        </h1>
        <Input
          allowClear
          prefix={<SearchOutlined style={{ color: "var(--text-dim)" }} />}
          placeholder="搜索歌曲"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{ width: 220 }}
          aria-label="search-input"
        />
        <div className="toolbar-spacer" />
        {native.isTauri && (
          <Button
            icon={
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <rect x="1.25" y="2.25" width="13.5" height="10.5" rx="2" stroke="currentColor" strokeWidth="1.5" />
                <rect x="7" y="7" width="6" height="4" rx="1" fill="currentColor" />
              </svg>
            }
            aria-label="悬浮播放器"
            title="悬浮播放器"
            onClick={() => void invoke("enter_floating").catch(() => message.error("无法打开悬浮播放器"))}
          />
        )}
        <Button onClick={() => setFeedbackOpen(true)}>反馈</Button>
        <Tooltip title={settings.progress ? migrationStatus(settings.progress) : "设置"}>
          <Badge dot={!!settings.progress} color="var(--ub-orange)">
            <Button ref={settingsButton} icon={<SettingOutlined />} aria-label="设置" onClick={settings.openSettings} />
          </Badge>
        </Tooltip>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setAddOpen(true)}>
          添加
        </Button>
      </header>}

      {settings.open && <SettingsPage settings={settings} />}
      <div className="app-body" hidden={settings.open}>
        <LibrarySidebar
          itemCount={items.length}
          playlists={playlists}
          items={items}
          selectedLibrary={resolvedSelection}
          onSelect={setSelectedLibrary}
          onCreate={() => setNameModal({ mode: "create" })}
          onRename={(playlist) => setNameModal({ mode: "rename", playlist })}
          onDelete={confirmDeletePlaylist}
        />
        <div className="app-main">
          <div className="library-heading" data-testid="library-heading">
            <div className="library-heading-main">
              {currentPlaylist ? (
                <PlaylistCover covers={playlistCoverUrls(currentPlaylist.songIds, items)} size={56} />
              ) : null}
              <div className="library-heading-text">
                <h2>{currentPlaylist ? currentPlaylist.name : "全部歌曲"}</h2>
                <span className="library-heading-meta">
                  {visibleItems.length} 首
                  {selection.managing ? ` · ${selection.visibleSelectedIds.length} 已选` : ""}
                </span>
              </div>
            </div>
            <div className="library-heading-actions">
              {visibleItems.length > 0 ? (
                <BatchActionBar
                  managing={selection.managing}
                  selectedCount={selectedItems.length}
                  allVisibleSelected={selection.allVisibleSelected}
                  hasPlayable={selectedItems.some(isPlayable)}
                  playlists={playlists}
                  currentPlaylistId={currentPlaylist?.id ?? null}
                  onEnter={selection.enter}
                  onExit={selection.exit}
                  onSelectAll={selection.selectAllVisible}
                  onClearVisible={selection.clearVisible}
                  onPlaySelected={handlePlaySelected}
                  onAddToQueue={() => handleAddToQueue(selectedIds)}
                  onAddToPlaylist={(playlistId) => handleAddManyToPlaylist(playlistId, selectedIds)}
                  onCreatePlaylist={() => setNameModal({ mode: "create", seedSongIds: selectedIds })}
                  onRemoveFromPlaylist={
                    currentPlaylist
                      ? () => {
                          const removed = removeManyFromPlaylist(currentPlaylist.id, selectedIds);
                          if (removed > 0) message.success(`已从歌单移除 ${removed} 首`);
                        }
                      : undefined
                  }
                  onDelete={() => confirmDeleteMany(selectedIds)}
                />
              ) : null}
              <Segmented
                data-testid="board-view-toggle"
                size="small"
                value={boardView}
                onChange={(value) => setBoardView(value as BoardViewMode)}
                options={[
                  { value: "grid", icon: <AppstoreOutlined />, label: "网格" },
                  { value: "list", icon: <UnorderedListOutlined />, label: "列表" },
                ]}
              />
            </div>
          </div>
          <Board
            items={visibleItems}
            playingId={currentId}
            playing={playing}
            viewMode={boardView}
            emptyKind={currentPlaylist ? "playlist" : "library"}
            selection={selectionView}
            onToggle={playFromLibrary}
            onRetry={(item) => retryImport(item.id)}
            onDelete={(item) => confirmDeleteMany([item.id])}
            onRename={renameVideo}
            playlists={playlists}
            onAddToPlaylist={handleAddToPlaylist}
            onAddToQueue={(item) => handleAddToQueue([item.id])}
            onCreatePlaylistFor={(item) => setNameModal({ mode: "create", seedSongIds: [item.id] })}
            onRemoveFromPlaylist={
              currentPlaylist ? (item) => removeFromPlaylist(currentPlaylist.id, item.id) : undefined
            }
            onMove={
              currentPlaylist
                ? (item, dir) => {
                    const index = currentPlaylist.songIds.indexOf(item.id);
                    if (index < 0) return;
                    moveInPlaylist(currentPlaylist.id, item.id, index + dir);
                  }
                : undefined
            }
          />
        </div>
      </div>

      <PlayerBar controls={controls} />

      {addOpen && <AddVideoModal open={!settings.open} playlistId={currentPlaylist?.id} onClose={() => setAddOpen(false)} />}
      <FeedbackModal open={feedbackOpen && !settings.open} onClose={() => setFeedbackOpen(false)} />
      {clipUrl && !settings.open && settings.clipboard && (
        <ClipboardImportPrompt key={clipUrl} url={clipUrl} onClose={() => setClipUrl(null)} />
      )}
      <PlaylistNameModal
        open={nameModal !== null && !settings.open}
        title={nameModal?.mode === "rename" ? "重命名歌单" : "新建歌单"}
        initialName={
          nameModal?.mode === "rename" ? nameModal.playlist.name : nextPlaylistName(playlists)
        }
        onSubmit={handleNameSubmit}
        onClose={() => setNameModal(null)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ConfigProvider theme={theme}>
      <AntApp>
        <BoardApp />
      </AntApp>
    </ConfigProvider>
  );
}
