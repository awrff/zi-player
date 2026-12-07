import { useState } from "react";
import { Button, Input, Modal, Space } from "antd";
import { LinkOutlined } from "@ant-design/icons";
import { useImportDialog } from "@/hooks/useImportDialog";
import { EpisodePickerModal } from "./EpisodePickerModal";
import { ImportDestination } from "./ImportDestination";

interface AddVideoModalProps {
  open: boolean;
  playlistId?: string;
  onClose: () => void;
}

export function AddVideoModal({ open, playlistId, onClose }: AddVideoModalProps) {
  const [url, setUrl] = useState("");
  const dialog = useImportDialog("modal", onClose, playlistId ? { kind: "existing", playlistId } : undefined);

  if (dialog.probe) {
    return (
      <EpisodePickerModal
        open={open}
        probe={dialog.probe}
        target={dialog.target}
        onClose={() => dialog.setProbe(null)}
        onEnqueued={dialog.close}
      />
    );
  }

  return (
    <Modal
      title="添加视频"
      open={open}
      onCancel={dialog.close}
      footer={[
        <Button key="cancel" onClick={dialog.close}>取消</Button>,
        <Button key="submit" type="primary" loading={dialog.loading} onClick={() => void dialog.submit(url)}>添加</Button>,
      ]}
    >
      <Space.Compact style={{ width: "100%" }}>
        <Input
          prefix={<LinkOutlined style={{ color: "var(--text-dim)" }} />}
          placeholder="粘贴 B 站链接，例如 https://www.bilibili.com/video/BV..."
          value={url}
          disabled={dialog.loading}
          onChange={(event) => setUrl(event.target.value)}
          onPressEnter={() => void dialog.submit(url)}
          allowClear
          aria-label="video-url-input"
        />
      </Space.Compact>
      <ImportDestination target={dialog.target} onChange={dialog.setTarget} disabled={dialog.loading} />
    </Modal>
  );
}
