import { useId } from "react";
import { Input, Select } from "antd";
import { nextPlaylistName } from "@/lib/playlist";
import { useVideoStore } from "@/store/videoStore";
import type { ImportTarget } from "@/types";

interface Props {
  target: ImportTarget | undefined;
  onChange: (target: ImportTarget | undefined) => void;
  disabled: boolean;
}

export function ImportDestination({ target, onChange, disabled }: Props) {
  const playlists = useVideoStore((state) => state.playlists);
  const id = useId();
  const value = target?.kind === "existing" ? target.playlistId : target?.kind ?? "";
  const changeDestination = (value: string) => {
    if (value === "new") onChange({ kind: "new", name: nextPlaylistName(playlists) });
    else if (value) onChange({ kind: "existing", playlistId: value });
    else onChange(undefined);
  };

  return (
    <div className="import-destination">
      <label id={id + "-label"} htmlFor={id}>导入到</label>
      <Select
        id={id}
        aria-labelledby={id + "-label"}
        value={value}
        onChange={changeDestination}
        disabled={disabled}
        options={[
          { value: "", label: "全部歌曲" },
          ...playlists.map((playlist) => ({ value: playlist.id, label: playlist.name })),
          { value: "new", label: "新建歌单" },
        ]}
      />
      {target?.kind === "new" && (
        <>
          <label htmlFor={id + "-name"}>歌单名称</label>
          <Input
            id={id + "-name"}
            value={target.name}
            disabled={disabled}
            onChange={(event) => onChange({ kind: "new", name: event.target.value })}
          />
        </>
      )}
    </div>
  );
}
