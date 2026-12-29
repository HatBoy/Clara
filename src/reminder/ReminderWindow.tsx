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
import { currentMonitor, primaryMonitor } from "@tauri-apps/api/window";
import { PhysicalPosition } from "@tauri-apps/api/dpi";
import ReminderToast, {
  beginToastExit,
  clearAllToastTimers,
  pauseToastExit,
  resumeToastExit,
  scheduleToastExit,
  snoozeMinutesForAction,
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
  if (!isTauri()) return;
  try {
    // 隐藏窗口在 Windows 下 currentMonitor() 可能返回 null，回退主屏避免定位跳过
    const mon = (await currentMonitor()) ?? (await primaryMonitor());
    if (!mon) return;
    const sf = mon.scaleFactor;
    const winW = Math.round(WINDOW_W * sf);
    const winH = Math.round(WINDOW_H * sf);
    const margin = Math.round(CORNER_MARGIN * sf);
    // 直接用物理坐标计算：规避多屏混 DPI 下 LogicalPosition 坐标换算偏移
    const x = corner
      ? mon.workArea.position.x + mon.workArea.size.width - winW - margin
      : mon.position.x + Math.round((mon.size.width - winW) / 2);
    const y = corner
      ? mon.workArea.position.y + mon.workArea.size.height - winH - margin
      : mon.position.y + Math.round(mon.size.height * 0.12);
    await getCurrentWebviewWindow().setPosition(new PhysicalPosition(x, y));
  } catch {
    // 非 Tauri 环境或显示器不可用时静默
  }
};

function ReminderWindow() {
  const [items, setItems] = useState<ReminderToastItem[]>([]);
  const [corner, setCorner] = useState(false);
  const themeModeRef = useRef<ThemeMode>("system");
  const keyRef = useRef(0);
  const hadItemsRef = useRef(false);

  const applyAppearance = useCallback(
    (themeMode: ThemeMode, notifyStyle: string, reposition = true) => {
      themeModeRef.current = themeMode;
      applyTheme(themeMode);
      const isCorner = notifyStyle === "corner";
      setCorner(isCorner);
      if (reposition) void positionWindow(isCorner);
    },
    [],
  );

  const refreshAppearance = useCallback(
    async (reposition = true) => {
      try {
        const s = toFrontendSettings(await fetchSettings());
        applyAppearance(s.themeMode, s.notifyStyle, reposition);
      } catch {
        // 后端未就绪等场景静默
      }
    },
    [applyAppearance],
  );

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

  // 事件到达：入列渲染并启动可暂停倒计时；同时监听原生 Alt+F4 隐藏清空残余卡片
  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    const pEvent = listen<ReminderEvent>("reminder-event", (e) => {
      // 仅在窗口从空新弹出时重算默认落位；已有可见卡片时不覆盖用户手动拖放位置
      void refreshAppearance(!hadItemsRef.current);
      const key = ++keyRef.current;
      setItems((prev) => [...prev, toToastItem(e.payload, key)]);
      scheduleToastExit(key, setItems);
    });
    const pDismiss = listen("reminder-dismiss-all", () => {
      clearAllToastTimers();
      hadItemsRef.current = false;
      setItems([]);
    });
    // 冷启动兜底：若窗口在监听挂载前已被 show 但无卡片到达，立即收起防隐形置顶挡点击
    void pEvent.then(async () => {
      if (disposed || hadItemsRef.current) return;
      const win = getCurrentWebviewWindow();
      if (await win.isVisible().catch(() => false)) {
        if (!disposed && !hadItemsRef.current) void win.hide().catch(() => {});
      }
    });
    pEvent.catch(() => {});
    pDismiss.catch(() => {});
    return () => {
      disposed = true;
      pEvent.then(
        (unlisten) => unlisten(),
        () => {},
      );
      pDismiss.then(
        (unlisten) => unlisten(),
        () => {},
      );
    };
  }, [refreshAppearance]);

  // 全部提醒淡出移除后隐藏窗口（仅当列表从非空变空时触发：避免挂载初跑 hide()
  // 与早期到达的 reminder-event + win.show() 竞态，同时守卫非 Tauri 直开不抛错）
  useEffect(() => {
    if (items.length > 0) {
      hadItemsRef.current = true;
      return;
    }
    if (!hadItemsRef.current || !isTauri()) return;
    hadItemsRef.current = false;
    void getCurrentWebviewWindow().hide().catch(() => {});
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
        : snoozeReminder(it.taskId, snoozeMinutesForAction(action), it.refStartIso);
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
        notifyPeer("reminder", {
          kind: "open-reminder",
          taskId: it.taskId,
          startIso: it.refStartIso,
          prep: it.prep,
        });
      } catch (e) {
        console.error("唤起主窗口失败", e);
      }
      beginToastExit(it.key, setItems);
    })();
  }, []);

  const handleDragStart = useCallback(() => {
    if (!isTauri()) return;
    void getCurrentWebviewWindow()
      .startDragging()
      .catch(() => {});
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
      onDragStart={handleDragStart}
    />
  );
}

export default ReminderWindow;
