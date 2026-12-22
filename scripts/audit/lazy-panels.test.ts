// App.tsx 视图级懒加载边界（2026-12-22 启动优化）：条件挂载的重面板必须经 lazyModule(() => import())
// + LazyPanel 渲染，否则入口 chunk 静态携带设置页 / 统计图表 / 数据源等非首屏代码；常驻渲染的
// 面板必须保持静态 import（启动即渲染，懒加载只会把首帧推迟）。build.chunkSizeWarningLimit 已按
// 桌面端放宽到 1000，构建期不再拦这类回胖，由本守卫替代
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(".");
const APP = path.join(ROOT, "src/App.tsx");

// 条件挂载、启动不需渲染的面板 / 弹层
const LAZY_PANELS = [
  "SearchModal",
  "InboxPanel",
  "DataSourcePanel",
  "ReportsPanel",
  "SettingsDialog",
  "OnboardingWizard",
  "BulkScheduleModal",
];
// 常驻渲染（display 切换保 SSE 流 / 画布状态）或首屏核心
const EAGER_PANELS = ["Sidebar", "ScheduleCanvas", "CopilotPanel", "StatsChatPanel", "ReminderToast"];

const appSource = () => fs.readFileSync(APP, "utf8");
const camel = (name: string) => name[0].toLowerCase() + name.slice(1);
const lazyDecl = (name: string) =>
  new RegExp(`const ${camel(name)} = lazyModule\\(\\(\\) =>\\s*import\\("\\./components/${name}"\\)`);
const lazyUse = (name: string) => `load={${camel(name)}}`;
const staticImport = (name: string) =>
  new RegExp(`^import (?:${name}|\\{[^}]*\\b${name}\\b[^}]*\\}) from "\\./components/${name}";$`, "m");
// 常驻面板可能是多行 `import X, {…} from`，只认静态 from 引用存在
const staticFrom = (name: string) => `from "./components/${name}";`;

describe("App.tsx lazy panel boundaries", () => {
  it("loads conditional panels via lazyModule(() => import()) only", () => {
    const src = appSource();
    const drift = LAZY_PANELS.filter(
      (n) => !lazyDecl(n).test(src) || !src.includes(lazyUse(n)) || staticImport(n).test(src),
    );
    expect(drift).toEqual([]);
  });

  it("keeps always-mounted panels as static imports", () => {
    const src = appSource();
    const drift = EAGER_PANELS.filter((n) => lazyDecl(n).test(src) || !src.includes(staticFrom(n)));
    expect(drift).toEqual([]);
  });

  it("classifies every lazyModule declaration (guard against list rot)", () => {
    const src = appSource();
    const declared = [...src.matchAll(/^const (\w+) = lazyModule\(/gm)].map((m) => m[1]).sort();
    expect(declared).toEqual(LAZY_PANELS.map(camel).sort());
    // 空闲预载覆盖导航可达的 5 个面板（首启访谈与批量弹窗按需加载即可），且吞掉预载异常防 unhandledrejection
    const preloaded = ["InboxPanel", "DataSourcePanel", "ReportsPanel", "SettingsDialog", "SearchModal"];
    for (const n of preloaded) expect(src).toContain(`void ${camel(n)}.ensure().catch(`);
  });
});
