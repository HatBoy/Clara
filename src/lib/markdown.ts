/** 剥离常见 Markdown 标记转为纯文本（用于待办标题、单行折叠摘要等纯文本落点） */
export function stripMarkdown(raw: string): string {
  // 逐行剥离行首标题/引用/列表前缀（支持多行与 "> - " 叠加）
  let s = raw
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => {
      let cur = line.trim();
      let prev: string;
      do {
        prev = cur;
        cur = cur.replace(/^(?:#{1,6}\s+|>\s*|[-*•]\s+|\d+[.、)]\s+)/, "").trimStart();
      } while (cur !== prev);
      return cur;
    })
    .filter(Boolean)
    .join(" ");

  s = s
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*\*([\s\S]+?)\*\*\*/g, "$1")
    .replace(/___([\s\S]+?)___/g, "$1")
    .replace(/\*\*([\s\S]+?)\*\*/g, "$1")
    .replace(/__([\s\S]+?)__/g, "$1")
    .replace(/~~([\s\S]+?)~~/g, "$1")
    .replace(/\*([^\s*](?:[^*]*[^\s*])?)\*/g, "$1")
    .replace(/(^|[^\w])_([^\s_](?:[^_]*[^\s_])?)_(?=[^\w]|$)/g, "$1$2");

  return s.replace(/\s+/g, " ").trim();
}
