/**
 * 确定性种子数据：对无 reload 后端实例经 REST 落库（隔离临时库，随跑随新）。
 *
 * 数字恒定原则——三视图在任意日期跑都渲染同样的内容，前后对比才有意义：
 * - 已排期：today-6 .. today+45 除「今天」外每天 5 场（工作时段固定时刻/时长/
 *   优先级轮转）。今天恒为空：杜绝测量窗口内触发日程提醒（过期提醒有宽限上限
 *   会被丢弃，过去日的事件安全）；周视图看本周、日/周/月视图翻到 +7 天时，
 *   落窗的日期全在种子覆盖内，内容与星期几无关。
 * - 待办：10 条无项目（收件箱徽标基线 = 10，作启动就绪信号）+ 5 条归项目。
 * - 首启入职访谈经 /api/onboarding/complete 显式跳过（否则每次开新库都弹向导）。
 */
/* global fetch, setTimeout */

/** 种子规格单源（报告 meta 与循环边界都从这里推导，改口径只动这一处）。 */
export const SEED_SPEC = {
  daysFrom: -6,
  daysTo: 45, // 不含今天（恒空，防测量中提醒触发）
  perDay: 5,
  inboxFree: 10, // 无项目待办（收件箱徽标基线，亦作页面就绪信号）
  inboxProject: 5,
  projects: 2,
  summary() {
    const days = this.daysTo - this.daysFrom; // 含界天数 - 今天
    return { scheduled: days * this.perDay, inbox: this.inboxFree + this.inboxProject, projects: this.projects };
  },
};

const pad = (n) => String(n).padStart(2, "0");

const naiveLocal = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T` +
  `${pad(d.getHours())}:${pad(d.getMinutes())}:00`;

const SLOTS = [
  { h: 9, dur: 60 },
  { h: 10.5, dur: 90 },
  { h: 13, dur: 60 },
  { h: 15, dur: 120 },
  { h: 16.5, dur: 45 },
];
const PRIOS = [2, 1, 3, 2, 2]; // 1 高 2 中 3 低，后端口径

async function postJson(baseUrl, path, body) {
  // 网络层瞬态（后端刚起时的连接 reset）重试一次——测量脚本必须容忍一次性抖动
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(baseUrl + path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        throw new Error(`种子 ${path} 失败 ${res.status}: ${detail}`);
      }
      return res.json();
    } catch (e) {
      if (e instanceof TypeError) {
        lastErr = e;
        await new Promise((r) => setTimeout(r, 500));
        continue;
      }
      throw e;
    }
  }
  throw lastErr;
}

async function getJson(baseUrl, path) {
  const res = await fetch(baseUrl + path);
  if (!res.ok) throw new Error(`种子自检 ${path} 失败 ${res.status}`);
  return res.json();
}

/** 小并发池（任务为 thunk——promise 创建即发请求，必须延迟到轮到它才创建）。 */
async function runPool(jobs, size) {
  for (let i = 0; i < jobs.length; i += size) {
    await Promise.all(jobs.slice(i, i + size).map((f) => f()));
  }
}

export async function seedBackend(baseUrl) {
  await postJson(baseUrl, "/api/onboarding/complete", { skipped: true });
  const projects = [
    await postJson(baseUrl, "/api/projects", { name: "基线项目甲", color: "#7c5cff" }),
    await postJson(baseUrl, "/api/projects", { name: "基线项目乙", color: "#12b5a5" }),
  ];

  const today = new Date();
  const jobs = [];
  for (let off = SEED_SPEC.daysFrom; off <= SEED_SPEC.daysTo; off++) {
    if (off === 0) continue; // 今天恒空（防测量中提醒触发）
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() + off);
    SLOTS.forEach((slot, i) => {
      const start = new Date(
        day.getFullYear(), day.getMonth(), day.getDate(),
        Math.floor(slot.h), (slot.h % 1) * 60,
      );
      jobs.push(() =>
        postJson(baseUrl, "/api/tasks", {
          title: `基线日程 D${off >= 0 ? "+" : ""}${off}-${i + 1}`,
          priority: PRIOS[i],
          start_time: naiveLocal(start),
          end_time: naiveLocal(new Date(start.getTime() + slot.dur * 60_000)),
          // 归属轮转（Math.abs 防 off 为负时取模出负索引）
          ...(off % 3 === i % 3 ? { project_id: projects[Math.abs(off + i) % 2].id } : {}),
          ...(i === 2 ? { notes: "性能基线种子" } : {}),
        }),
      );
    });
  }
  for (let i = 1; i <= SEED_SPEC.inboxFree; i++) {
    jobs.push(() => postJson(baseUrl, "/api/tasks", { title: `基线待办 ${i}`, priority: [1, 2, 2, 3][i % 4] }));
  }
  for (let i = 1; i <= SEED_SPEC.inboxProject; i++) {
    jobs.push(() =>
      postJson(baseUrl, "/api/tasks", { title: `基线项目待办 ${i}`, priority: 2, project_id: projects[i % 2].id }),
    );
  }
  await runPool(jobs, 8);

  const wantInbox = SEED_SPEC.inboxFree + SEED_SPEC.inboxProject;
  const unscheduled = await getJson(baseUrl, "/api/tasks?unscheduled=true");
  if (unscheduled.length !== wantInbox) {
    throw new Error(`种子自检失败：未排期待办 ${unscheduled.length} 条，期望 ${wantInbox}`);
  }
  return SEED_SPEC.summary();
}
