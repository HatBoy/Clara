/**
 * Enter / Escape 键盘处理器必须有 IME 组合态守卫。
 *
 * 输入法确认拼音的那次 Enter 与清拼音的 Esc，浏览器照常派发 keydown；无守卫的处理器会把
 * 「确认拼音」当成「确认标题」提前提交、把「清拼音」当成「关弹层」。
 * - React 合成事件处理器（onKeyDown 等属性）：`e.isComposing` 不存在（React 只拷贝
 *   KeyboardEventInterface，运行时恒 undefined），必须经 `e.nativeEvent.isComposing`。
 * - 原生 addEventListener("keydown", …) 监听：直接用 `e.isComposing`，capture 级同样要加。
 *
 * 已登记的例外：`e.key === "Enter" || e.key === " "` 是 role="button" 非文本控件的激活
 * 模式（无可编辑焦点、输入法不可达），规则自动豁免；修饰键组合提交等其它例外在调用点用
 * `// eslint-disable-next-line clara/ime-composing-guard -- 理由` 显式豁免。
 */
const KEY_ATTRS = new Set(["onKeyDown", "onKeyUp", "onKeyPress"]);
const NATIVE_EVENTS = new Set(["keydown", "keyup", "keypress"]);
const TARGET_KEYS = new Set(["Enter", "Escape"]);

const isFn = (node) =>
  node != null && (node.type === "ArrowFunctionExpression" || node.type === "FunctionExpression");

/** 不进入嵌套函数地遍历节点 */
function walk(node, visit) {
  if (node == null || typeof node.type !== "string") return;
  visit(node);
  for (const key of Object.keys(node)) {
    if (key === "parent" || key === "loc" || key === "range" || key === "tokens" || key === "comments") continue;
    const child = node[key];
    if (Array.isArray(child)) {
      for (const c of child) if (c && typeof c.type === "string" && !isFn(c)) walk(c, visit);
    } else if (child && typeof child.type === "string" && !isFn(child)) {
      walk(child, visit);
    }
  }
}

function analyse(fn) {
  const param = fn.params[0];
  const eventName = param != null && param.type === "Identifier" ? param.name : null;
  const result = { eventName, comparisons: [], nativeComposing: false, directComposing: null };
  if (eventName == null) return result;
  walk(fn.body, (node) => {
    if (node.type === "MemberExpression" && !node.computed && node.property.name === "isComposing") {
      if (node.object.type === "MemberExpression" && node.object.property.name === "nativeEvent") {
        result.nativeComposing = true;
      } else if (node.object.type === "Identifier") {
        result.directComposing = node;
      }
      return;
    }
    if (node.type !== "BinaryExpression" || !node.operator.includes("=")) return;
    const isKey = (side) =>
      side.type === "MemberExpression" && !side.computed && side.property.name === "key" &&
      side.object.type === "Identifier" && side.object.name === eventName;
    const isTarget = (side, keys) => side.type === "Literal" && keys.has(side.value);
    if ((isKey(node.left) && isTarget(node.right, TARGET_KEYS)) || (isKey(node.right) && isTarget(node.left, TARGET_KEYS))) {
      result.comparisons.push(node);
    }
  });
  result.comparisons = result.comparisons.filter((cmp) => !isButtonActivation(cmp, eventName));
  return result;
}

/** `e.key === "Enter" || e.key === " "`：Enter 与 Space 并列即按钮激活模式，IME 不可达 */
function isButtonActivation(cmp, eventName) {
  const isSpace = (side) =>
    side.type === "BinaryExpression" && side.operator.includes("=") &&
    ((side.left.type === "MemberExpression" && side.left.property.name === "key" &&
      side.left.object.type === "Identifier" && side.left.object.name === eventName &&
      side.right.type === "Literal" && side.right.value === " ") ||
     (side.right.type === "MemberExpression" && side.right.property.name === "key" &&
      side.right.object.type === "Identifier" && side.right.object.name === eventName &&
      side.left.type === "Literal" && side.left.value === " "));
  const parent = cmp.parent;
  if (parent == null || parent.type !== "LogicalExpression" || parent.operator !== "||") return false;
  return isSpace(parent.left) || isSpace(parent.right);
}

/** @type {import("eslint").Rule.RuleModule} */
export default {
  meta: {
    type: "problem",
    docs: {
      description:
        "Enter/Escape 处理器必须带 IME 组合态守卫（合成事件经 nativeEvent.isComposing，原生监听直接 isComposing）",
    },
    schema: [],
    messages: {
      needsNativeGuard:
        "此 Enter/Escape 处理器缺少 IME 守卫：首行加 `if ({{e}}.nativeEvent.isComposing) return;` 或按键判定内联 `&& !{{e}}.nativeEvent.isComposing`。合成事件上 `{{e}}.isComposing` 不存在，必须经 nativeEvent。",
      needsNativeListenerGuard:
        "此 Enter/Escape 原生监听缺少 IME 守卫：首判并入 `{{e}}.key !== \"Escape\" || {{e}}.isComposing`（capture 级同样要加）。",
      syntheticHasNoIsComposing:
        "合成事件上 isComposing 恒为 undefined（React 只拷贝 KeyboardEventInterface），守卫静默失效——改用 {{e}}.nativeEvent.isComposing。",
      nativeHasNoNativeEvent: "原生 KeyboardEvent 没有 nativeEvent 属性——直接用 {{e}}.isComposing。",
    },
  },
  create(context) {
    const nativeNames = new Set();
    const syntheticNames = new Set();
    const candidates = [];

    const addNamed = (node) => {
      if (isFn(node.init) && node.id.type === "Identifier") {
        candidates.push({ fn: node.init, name: node.id.name });
      }
    };

    return {
      JSXAttribute(node) {
        if (!KEY_ATTRS.has(node.name.name)) return;
        const expr = node.value && node.value.type === "JSXExpressionContainer" ? node.value.expression : null;
        if (isFn(expr)) candidates.push({ fn: expr, name: null, kind: "synthetic" });
        else if (expr != null && expr.type === "Identifier") syntheticNames.add(expr.name);
      },
      Property(node) {
        if (node.key.type !== "Identifier" || !KEY_ATTRS.has(node.key.name)) return;
        if (isFn(node.value)) candidates.push({ fn: node.value, name: null, kind: "synthetic" });
        else if (node.value.type === "Identifier") syntheticNames.add(node.value.name);
      },
      CallExpression(node) {
        const { callee, arguments: args } = node;
        if (callee.type !== "MemberExpression" || callee.property.name !== "addEventListener") return;
        if (args.length < 2 || args[0].type !== "Literal" || !NATIVE_EVENTS.has(args[0].value)) return;
        if (isFn(args[1])) candidates.push({ fn: args[1], name: null, kind: "native" });
        else if (args[1].type === "Identifier") nativeNames.add(args[1].name);
      },
      VariableDeclarator: addNamed,
      "Program:exit"() {
        for (const c of candidates) {
          const kind = c.kind ?? (nativeNames.has(c.name) ? "native" : syntheticNames.has(c.name) ? "synthetic" : null);
          if (kind == null) continue;
          const { eventName, comparisons, nativeComposing, directComposing } = analyse(c.fn);
          if (comparisons.length === 0) continue;
          const at = comparisons[0];
          const data = { e: eventName };
          if (kind === "synthetic" && !nativeComposing) {
            context.report({ node: at, messageId: "needsNativeGuard", data });
          } else if (kind === "native" && directComposing == null) {
            context.report({ node: at, messageId: "needsNativeListenerGuard", data });
          }
          if (kind === "synthetic" && directComposing) {
            context.report({ node: directComposing, messageId: "syntheticHasNoIsComposing", data });
          } else if (kind === "native" && nativeComposing) {
            context.report({ node: at, messageId: "nativeHasNoNativeEvent", data });
          }
        }
      },
    };
  },
};
