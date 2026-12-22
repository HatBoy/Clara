// 聊天面板与报告/提案短句共享 Markdown 渲染器：
// memo 隔离避免流式每帧重解析全部历史消息；拦截外链改走系统浏览器防 WebView 跳转；
// 表格包裹横向滚动容器防 420px 窄栏撑破气泡；InlineMarkdown 解包 <p> 适配单行/短句。
import { memo, useMemo, type ComponentPropsWithoutRef } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { openExternal } from "../../lib/tauri";

const ExternalLink = ({ href, children, ...props }: ComponentPropsWithoutRef<"a">) => (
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
);

const MARKDOWN_COMPONENTS: Components = {
  a: ExternalLink,
  table: ({ children, ...props }: ComponentPropsWithoutRef<"table">) => (
    <div className="chat-md-table-wrap">
      <table {...props}>{children}</table>
    </div>
  ),
};

const INLINE_COMPONENTS: Components = {
  a: ExternalLink,
  p: ({ children }) => <>{children}</>,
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

/** 行内 Markdown 渲染器：用于已位于 <p>/<span> 等行内容器中的 AI 短句（总评、建议条目、卡片摘要等） */
export const InlineMarkdown = memo(function InlineMarkdown({
  content,
  components,
}: {
  content: string;
  components?: Components;
}) {
  const merged = useMemo(
    () => (components ? { ...INLINE_COMPONENTS, ...components } : INLINE_COMPONENTS),
    [components],
  );
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={merged}>
      {content}
    </ReactMarkdown>
  );
});

/** 剥离常见 Markdown 标记转为纯文本（用于待办标题、单行折叠摘要等纯文本落点） */
export function stripMarkdown(raw: string): string {
  let s = raw.trim();
  // 剥离行首标题/引用/列表前缀（支持 "> - " 叠加）
  let prev: string;
  do {
    prev = s;
    s = s.replace(/^(?:#{1,6}\s+|>\s*|[-*•]\s+|\d+[.、)]\s+)/, "").trimStart();
  } while (s !== prev);

  return s
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/~~([^~]+)~~/g, "$1")
    .replace(/\*([^\s*](?:[^*]*[^\s*])?)\*/g, "$1")
    .replace(/(^|[^\w])_([^\s_](?:[^_]*[^\s_])?)_(?=[^\w]|$)/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
}
