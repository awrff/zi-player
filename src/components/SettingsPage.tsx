import { Alert, Button, Spin, Switch } from "antd";
import { FolderOpenOutlined } from "@ant-design/icons";
import type { useSettings } from "@/hooks/useSettings";
import type { CacheMigrationProgress } from "@/lib/native";

const NUMBER = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 1 });

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${NUMBER.format(bytes)} B`;
  if (bytes < 1024 ** 2) return `${NUMBER.format(bytes / 1024)} KB`;
  if (bytes < 1024 ** 3) return `${NUMBER.format(bytes / 1024 ** 2)} MB`;
  return `${NUMBER.format(bytes / 1024 ** 3)} GB`;
}

export function migrationStatus(progress: CacheMigrationProgress): string {
  switch (progress.stage) {
    case "waiting": return "等待当前导入完成";
    case "preparing": return "正在检查缓存目录";
    case "switching": return "正在切换缓存目录";
    case "copying": return "正在复制缓存";
  }
}

export function SettingsPage({ settings }: { settings: ReturnType<typeof useSettings> }) {
  const { cache, progress, migrationError, loadError, load, picking, chooseCache, restoreCache,
    openCacheDirectory, floatOnClose, savingFloat, changeFloat, clipboard, changeClipboard } = settings;

  return (
    <main className="settings-page" aria-label="设置">
      <div className="settings-content">
        {loadError && (
          <Alert
            type="error"
            showIcon
            title="部分设置未能读取"
            action={<Button size="small" onClick={() => void load()}>重试</Button>}
          />
        )}
        <section className="settings-panel" aria-labelledby="settings-cache">
          <h2 id="settings-cache">缓存</h2>
          <div className="settings-directory">
            <div className="settings-directory-info">
              <div className="settings-label">当前缓存目录</div>
              <p className="settings-path" id="current-cache-directory">
                {cache?.directory ?? (loadError ? "无法读取" : "正在读取…")}
              </p>
            </div>
            <div className="settings-actions">
              <Button
                icon={<FolderOpenOutlined aria-hidden />}
                aria-describedby="current-cache-directory"
                disabled={!cache || !!progress}
                onClick={openCacheDirectory}
              >
                打开目录
              </Button>
              <Button disabled={!cache || !!progress || picking} onClick={() => void chooseCache()}>更改目录</Button>
              <Button
                type="text"
                disabled={!cache || cache.directory === cache.defaultDirectory || !!progress || picking}
                onClick={restoreCache}
              >
                恢复默认
              </Button>
            </div>
          </div>
          {progress && (
            <div className="settings-migration">
              <div className="settings-migration-label">
                <span role="status" id="cache-progress-label">{migrationStatus(progress)}</span>
                {progress.stage === "copying"
                  ? <span>{formatSize(progress.copiedBytes)} / {formatSize(progress.totalBytes)}</span>
                  : <Spin size="small" />}
              </div>
              {progress.stage === "copying" && (
                <progress
                  className="settings-progress"
                  aria-labelledby="cache-progress-label"
                  max={progress.totalBytes || 1}
                  value={progress.totalBytes ? progress.copiedBytes : 1}
                />
              )}
            </div>
          )}
          {cache?.warning && <Alert type="warning" showIcon title="缓存迁移清理未完成" description={cache.warning} />}
          {migrationError && <Alert type="error" showIcon title="无法迁移缓存" description={migrationError} />}
        </section>

        <section className="settings-panel" aria-labelledby="settings-behavior">
          <h2 id="settings-behavior">应用行为</h2>
          <div className="settings-row">
            <div>
              <div id="settings-float-label" className="settings-label">关闭主窗口时切换到悬浮播放器</div>
              <p id="settings-float-help">关闭此选项时，播放器会留在系统托盘。</p>
            </div>
            <Switch
              aria-labelledby="settings-float-label"
              aria-describedby="settings-float-help"
              checked={floatOnClose ?? false}
              loading={savingFloat || (floatOnClose === undefined && !loadError)}
              disabled={floatOnClose === undefined}
              onChange={(enabled) => void changeFloat(enabled)}
            />
          </div>
          <div className="settings-row">
            <div>
              <div id="settings-clipboard-label" className="settings-label">从剪贴板检测可导入链接</div>
              <p id="settings-clipboard-help">打开或返回主窗口时，提示导入剪贴板中的视频链接。</p>
            </div>
            <Switch
              aria-labelledby="settings-clipboard-label"
              aria-describedby="settings-clipboard-help"
              checked={clipboard}
              onChange={changeClipboard}
            />
          </div>
        </section>
      </div>
    </main>
  );
}
