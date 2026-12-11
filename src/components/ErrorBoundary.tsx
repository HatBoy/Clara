import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  /** 局部面板/卡片级轻量兜底（不撑满 100vh，提供原地重试以免炸垮整窗） */
  compact?: boolean;
  /** 兜底标题前缀（如「建议卡片」「助手面板」） */
  label?: string;
}

interface State {
  error: Error | null;
}

/**
 * 错误边界（顶层 + 局部面板/卡片隔离复用）：任一组件在 render 期因异常 payload
 * （日期 NaN、proposal 形状不符等）抛错时，避免整个 WebView 白屏；compact 形态
 * 将故障锁在单张卡片或子面板内，不影响主窗口其余区域正常使用与设置自救。
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // 保留栈信息供用户反馈/开发排查（WebView 控制台可读）
    console.error("界面渲染异常", this.props.label ?? "root", error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      if (this.props.compact) {
        return (
          <div
            role="alert"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              padding: "10px 12px",
              borderRadius: 8,
              border: "1px solid var(--border, rgba(128,128,128,0.25))",
              background: "var(--surface-soft, rgba(128,128,128,0.06))",
              fontSize: 12,
              color: "var(--text-muted, inherit)",
            }}
          >
            <span>{this.props.label ? `${this.props.label}渲染异常` : "区块渲染异常"}</span>
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
              style={{
                padding: "3px 9px",
                fontSize: 12,
                borderRadius: 6,
                border: "1px solid var(--border, rgba(128,128,128,0.3))",
                background: "transparent",
                color: "inherit",
                cursor: "pointer",
              }}
            >
              重试
            </button>
          </div>
        );
      }
      return (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            height: "100vh",
            gap: 12,
            fontFamily: "inherit",
          }}
        >
          <div style={{ fontSize: 15, fontWeight: 600 }}>界面出现异常</div>
          <div style={{ fontSize: 12, opacity: 0.7, maxWidth: 420, textAlign: "center" }}>
            {this.state.error.message || "未知错误"}
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{ padding: "6px 14px", fontSize: 13, cursor: "pointer" }}
          >
            重新加载
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
