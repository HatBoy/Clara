// 聊天面板共享 Markdown 渲染器（CopilotPanel / StatsChatPanel 共用）：
// memo 隔离避免流式每帧重解析全部历史消息；拦截外链改走系统浏览器防 WebView 跳转；
// 表格包裹横向滚动容器防 420px 窄栏撑破气泡。
import { memo, type ComponentPropsWithoutRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { openExternal } from "../../lib/tauri";

const MARKDOWN_COMPONENTS = {
  a: ({ href, children, ...props }: ComponentPropsWithoutRef<"a">) => (
    <a
      {...props}
      href={href}
      onClick={(e) => {
        if (!href) return;
        e.preventDefault();
        openExternal(href);
      }}
    >
      {children}
    </a>
  ),
  table: ({ children, ...props }: ComponentPropsWithoutRef<"table">) => (
    <div className="chat-md-table-wrap">
      <table {...props}>{children}</table>
    </div>
  ),
};

export const ChatMarkdown = memo(function ChatMarkdown({
  content,
  className,
}: {
  content: string;
  className: string;
}) {
  return (
    <div className={className}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN_COMPONENTS}>
        {content}
      </ReactMarkdown>
    </div>
  );
});
