import { useId } from "react";
import { Input } from "antd";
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
      <label htmlFor={id}>导入到</label>
      <select id={id} value={value} onChange={(event) => changeDestination(event.target.value)} disabled={disabled}>
        <option value="">全部歌曲</option>
        {playlists.map((playlist) => <option key={playlist.id} value={playlist.id}>{playlist.name}</option>)}
        <option value="new">新建歌单</option>
      </select>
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
