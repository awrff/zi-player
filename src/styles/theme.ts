import type { ThemeConfig } from "antd";

/** Ubuntu-flavoured Ant Design theme: aubergine/orange with translucent surfaces. */
export const theme: ThemeConfig = {
  token: {
    colorPrimary: "#e95420",
    colorInfo: "#e95420",
    colorBgBase: "#1b1018",
    colorTextBase: "#f5f5f7",
    colorBgContainer: "rgba(255,255,255,0.08)",
    colorBgElevated: "rgba(40,26,36,0.92)",
    colorBgSpotlight: "rgba(28,16,24,0.96)",
    colorTextLightSolid: "#efe6ec",
    colorBorder: "rgba(255,255,255,0.16)",
    colorBorderSecondary: "rgba(255,255,255,0.1)",
    borderRadius: 12,
    borderRadiusLG: 12,
    fontFamily:
      'Ubuntu, "Ubuntu Sans", "Segoe UI", system-ui, -apple-system, sans-serif',
  },
  components: {
    Select: {
      optionActiveBg: "rgba(255,255,255,0.08)",
      optionSelectedBg: "#382630",
      controlItemBgActiveHover: "#402d39",
      optionSelectedColor: "#f5f5f7",
    },
    Modal: {
      contentBg: "rgba(40,26,36,0.96)",
      headerBg: "transparent",
      titleColor: "#f5f5f7",
      titleFontSize: 18,
    },
    Popconfirm: {
      colorBgElevated: "rgba(40,26,36,0.96)",
    },
    Slider: {
      railBg: "rgba(255,255,255,0.18)",
      railHoverBg: "rgba(255,255,255,0.24)",
    },
    Tooltip: {
      colorBgSpotlight: "rgba(28,16,24,0.96)",
      colorTextLightSolid: "#efe6ec",
    },
  },
};
