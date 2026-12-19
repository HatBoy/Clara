// 提醒独立窗口（"通知形式 = 居中/右下角悬浮框"的承载页）：无边框/透明/置顶/
// 不占任务栏/不抢焦点的独立 Tauri 窗口。主窗口是 SSE 消费侧，收事件后经
// lib/tauri.ts 的 forwardReminderEvent 驱动本窗口显示；本窗口渲染卡片、按设置
// 定位，并在全部提醒淡出移除后自行 hide。窗口常驻复用不销毁。
import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  getCurrentWebviewWindow,
  WebviewWindow,
} from "@tauri-apps/api/webviewWindow";
import { currentMonitor } from "@tauri-apps/api/window";
import { LogicalPosition } from "@tauri-apps/api/dpi";
import ReminderToast, {
  beginToastExit,
  pauseToastExit,
  resumeToastExit,
  scheduleToastExit,
  toToastItem,
  type ReminderAction,
  type ReminderToastItem,
} from "../components/ReminderToast";
import {
  fetchSettings,
  snoozeReminder,
  toFrontendSettings,
  updateTask,
  type ReminderEvent,
} from "../lib/api";
import { applyTheme, type ThemeMode } from "../lib/settings";
import { notifyPeer, onPeerSync } from "../lib/sync";
import { isTauri } from "../lib/tauri";

// 窗口尺寸（逻辑像素，与 tauri.conf.json 的 reminder 窗口声明同步）
const WINDOW_W = 420;
const WINDOW_H = 300;
const CORNER_MARGIN = 16;

const positionWindow = async (corner: boolean) => {
  try {
    const mon = await currentMonitor();
    if (!mon) return;
    const sf = mon.scaleFactor;
    const mw = mon.size.width / sf;
    const mh = mon.size.height / sf;
    const mx = mon.position.x / sf;
    const my = mon.position.y / sf;
    const wx = mon.workArea.position.x / sf;
    const wy = mon.workArea.position.y / sf;
    const ww = mon.workArea.size.width / sf;
    const wh = mon.workArea.size.height / sf;
    const x = corner ? wx + ww - WINDOW_W - CORNER_MARGIN : mx + (mw - WINDOW_W) / 2;
    const y = corner ? wy + wh - WINDOW_H - CORNER_MARGIN : my + mh * 0.12;
    await getCurrentWebviewWindow().setPosition(
      new LogicalPosition(Math.round(x), Math.round(y)),
    );
  } catch {
    // 非 Tauri 环境直开此页时静默
  }
};

function ReminderWindow() {
  const [items, setItems] = useState<ReminderToastItem[]>([]);
  const [corner, setCorner] = useState(false);
  const themeModeRef = useRef<ThemeMode>("system");
  const keyRef = useRef(0);

  const applyAppearance = useCallback((themeMode: ThemeMode, notifyStyle: string) => {
    themeModeRef.current = themeMode;
    applyTheme(themeMode);
    const isCorner = notifyStyle === "corner";
    setCorner(isCorner);
    void positionWindow(isCorner);
  }, []);

  const refreshAppearance = useCallback(async () => {
    try {
      const s = toFrontendSettings(await fetchSettings());
      applyAppearance(s.themeMode, s.notifyStyle);
    } catch {
      // 后端未就绪等场景静默
    }
  }, [applyAppearance]);

  // 挂载定位 + 拉取设置
  useEffect(() => {
    void positionWindow(false);
    void refreshAppearance();
  }, [refreshAppearance]);

  // 监听系统暗色切换
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme(themeModeRef.current);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // 同步主窗设置变更（避免弹出瞬间才重拉导致主题/位置跳变）
  useEffect(() => {
    let disposed = false;
    let unlisten: () => void = () => {};
    onPeerSync((payload) => {
      if (payload.kind === "settings") {
        applyAppearance(payload.settings.themeMode, payload.settings.notifyStyle);
      }
    }).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten();
    };
  }, [applyAppearance]);

  // 事件到达：入列渲染并启动可暂停倒计时
  useEffect(() => {
    const promise = listen<ReminderEvent>("reminder-event", (e) => {
      void refreshAppearance();
      const key = ++keyRef.current;
      setItems((prev) => [...prev, toToastItem(e.payload, key)]);
      scheduleToastExit(key, setItems);
    });
    promise.catch(() => {});
    return () => {
      promise.then(
        (unlisten) => unlisten(),
        () => {},
      );
    };
  }, [refreshAppearance]);

  // 全部提醒淡出移除后隐藏窗口
  useEffect(() => {
    if (items.length === 0) void getCurrentWebviewWindow().hide().catch(() => {});
  }, [items]);

  const handleClose = useCallback((key: number) => {
    beginToastExit(key, setItems);
  }, []);

  const handleCloseAll = useCallback(() => {
    setItems((prev) => {
      const keys = prev.filter((it) => !it.leaving).map((it) => it.key);
      if (keys.length > 0) {
        window.setTimeout(() => {
          for (const k of keys) beginToastExit(k, setItems);
        }, 0);
      }
      return prev;
    });
  }, []);

  const handlePause = useCallback((key: number) => {
    pauseToastExit(key);
  }, []);

  const handleResume = useCallback((key: number) => {
    resumeToastExit(key, setItems);
  }, []);

  const handleAction = useCallback((it: ReminderToastItem, action: ReminderAction) => {
    if (!it.taskId || it.busyAction) return;
    pauseToastExit(it.key);
    setItems((prev) =>
      prev.map((x) =>
        x.key === it.key ? { ...x, busyAction: action, error: undefined } : x,
      ),
    );
    const req =
      action === "done"
        ? updateTask(it.taskId, { done: true })
        : snoozeReminder(it.taskId, action === "snooze10" ? 10 : 60, it.refStartIso);
    req
      .then(() => {
        notifyPeer("reminder", { kind: "reload" });
        beginToastExit(it.key, setItems);
      })
      .catch((e) => {
        console.error("提醒操作失败", action, e);
        setItems((prev) =>
          prev.map((x) =>
            x.key === it.key
              ? { ...x, busyAction: undefined, error: "操作失败，点重试" }
              : x,
          ),
        );
      });
  }, []);

  const handleOpenMain = useCallback((it: ReminderToastItem) => {
    if (!isTauri()) return;
    void (async () => {
      try {
        const main = await WebviewWindow.getByLabel("main");
        if (!main) return;
        await main.show();
        await main.unminimize();
        await main.setFocus();
      } catch (e) {
        console.error("唤起主窗口失败", e);
      }
      beginToastExit(it.key, setItems);
    })();
  }, []);

  return (
    <ReminderToast
      items={items}
      corner={corner}
      onClose={handleClose}
      onCloseAll={handleCloseAll}
      onAction={handleAction}
      onOpenMain={handleOpenMain}
      onPause={handlePause}
      onResume={handleResume}
    />
  );
}

export default ReminderWindow;
