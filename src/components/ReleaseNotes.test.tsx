import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ReleaseNotes } from "./ReleaseNotes";

const notes = `## ZI Player 1.1.0

### 新增

- 删除歌曲时清理缓存。

**完整更新日志：** https://github.com/awrff/zi-player/compare/v1.0.0...v1.1.0`;

describe("ReleaseNotes", () => {
  it("renders headings, lists, bold text, and links", () => {
    const view = render(<ReleaseNotes text={notes} />);
    expect(view.getByRole("heading", { name: "ZI Player 1.1.0" })).toBeInTheDocument();
    expect(view.getByRole("heading", { name: "新增" })).toBeInTheDocument();
    expect(view.getByRole("listitem")).toHaveTextContent("删除歌曲时清理缓存。");
    expect(view.getByText("完整更新日志：").tagName).toBe("STRONG");
    expect(view.getByRole("link")).toHaveAttribute(
      "href",
      "https://github.com/awrff/zi-player/compare/v1.0.0...v1.1.0",
    );
  });
});

it("renders HTTPS and loopback screenshots and falls back to alternative text", () => {
  const view = render(<ReleaseNotes text={[
    "![悬浮框](http://127.0.0.1:18743/screenshots/floating.png)",
    "![菜单](https://example.com/menu.png)",
    "![不加载](http://example.com/unsafe.png)",
    "![无效地址](javascript:alert)",
  ].join("\n")} />);
  const screenshot = view.getByRole("img", { name: "悬浮框" });
  expect(screenshot).toHaveAttribute("src", "http://127.0.0.1:18743/screenshots/floating.png");
  expect(view.getByRole("img", { name: "菜单" })).toHaveAttribute("src", "https://example.com/menu.png");
  expect(view.getByText("不加载")).toBeInTheDocument();
  expect(view.getByText("无效地址")).toBeInTheDocument();
  fireEvent.error(screenshot);
  expect(view.queryByRole("img", { name: "悬浮框" })).not.toBeInTheDocument();
  expect(view.getByText("悬浮框")).toBeInTheDocument();
});
