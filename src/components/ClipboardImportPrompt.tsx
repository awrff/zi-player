import { Button, Modal, Typography } from "antd";
import { CopyOutlined, PlusOutlined } from "@ant-design/icons";
import { useImportDialog } from "@/hooks/useImportDialog";
import { EpisodePickerModal } from "./EpisodePickerModal";
import { ImportDestination } from "./ImportDestination";

interface ClipboardImportPromptProps {
  url: string;
  onClose: () => void;
}

export function ClipboardImportPrompt({ url, onClose }: ClipboardImportPromptProps) {
  const dialog = useImportDialog("clipboard", onClose);
  if (dialog.probe) {
    return (
      <EpisodePickerModal
        open
        probe={dialog.probe}
        target={dialog.target}
        onClose={() => dialog.setProbe(null)}
        onEnqueued={dialog.close}
      />
    );
  }

  return (
    <Modal
      title="检测到剪贴板中的视频链接"
      open
      onCancel={dialog.close}
      footer={[
        <Button key="ignore" onClick={dialog.close}>忽略</Button>,
        <Button key="import" type="primary" icon={<PlusOutlined />} loading={dialog.loading} onClick={() => void dialog.submit(url)}>
          导入
        </Button>,
      ]}
    >
      <Typography.Paragraph
        style={{ wordBreak: "break-all", color: "var(--text-dim)" }}
        copyable={{ icon: <CopyOutlined /> }}
      >
        {url}
      </Typography.Paragraph>
      <ImportDestination target={dialog.target} onChange={dialog.setTarget} disabled={dialog.loading} />
    </Modal>
  );
}
