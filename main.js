const {
  ItemView,
  MarkdownRenderer,
  Notice,
  Plugin,
  PluginSettingTab,
  Setting,
  TFile,
} = require("obsidian");

const VIEW_TYPE = "liming-dashboard-view";
const DEFAULT_SETTINGS = {
  openOnStartup: true,
  summaryFolder: "00 系统/每日摘要",
  dailyNotesFolder: "90 日记",
  taskFolder: "50 任务",
  wikiFolder: "30 Wiki",
  projectsFolder: "10 项目",
  activeProjectsFolder: "10 项目/进行中",
  domainsFolder: "20 领域",
  inboxFolder: "01 收件箱",
  resourcesFolder: "40 资料库",
  overviewPath: "00 系统/总览.base",
  taskOverviewPath: "50 任务/任务总览",
  maintenanceRulesPath: "00 系统/AI 维护规则",
  migrationMapPath: "00 系统/迁移映射",
  changelogPath: "00 系统/更新日志",
  excludedPathsText: "My api.md",
  countdownsText: "",
};

const PLUGIN_VERSION = "0.7.0";

function normalizeFolder(folder) {
  return String(folder || "").replace(/^\/+|\/+$/g, "");
}

function inFolder(path, folder) {
  const normalized = normalizeFolder(folder);
  return normalized ? path === normalized || path.startsWith(`${normalized}/`) : false;
}

function isHiddenPath(path) {
  return path.split("/").some((part) => part.startsWith("."));
}

function pathListFromText(text) {
  return String(text || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function isInPathList(path, entries) {
  return entries.some((entry) => path === entry || inFolder(path, entry));
}

function localDay(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dayOrdinal(day) {
  const match = String(day || "")
    .trim()
    .replace(/[./年月]/g, "-")
    .replace(/日$/, "")
    .match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!match) return undefined;
  const [, year, month, date] = match.map(Number);
  const ordinal = Date.UTC(year, month - 1, date);
  const parsed = new Date(ordinal);
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== date
  ) return undefined;
  return ordinal;
}

function parseCountdowns(text) {
  return String(text || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [title, date, ...noteParts] = line.split(/[|｜]/).map((part) => part.trim());
      return { title, date, note: noteParts.join(" | ") };
    })
    .filter((item) => item.title && dayOrdinal(item.date) !== undefined);
}

function countdownRows(text, today = localDay()) {
  const todayOrdinal = dayOrdinal(today);
  return parseCountdowns(text)
    .map((item) => ({
      ...item,
      days: Math.round((dayOrdinal(item.date) - todayOrdinal) / 86400000),
    }))
    .sort((a, b) => {
      const aPast = a.days < 0;
      const bPast = b.days < 0;
      if (aPast !== bPast) return aPast ? 1 : -1;
      return aPast ? b.days - a.days : a.days - b.days;
    });
}

function shortDateTime(timestamp) {
  const date = new Date(timestamp);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `${month}-${day} ${hour}:${minute}`;
}

function greeting(date = new Date()) {
  const hour = date.getHours();
  if (hour < 6) return "夜深了，慢一点也没关系";
  if (hour < 12) return "早上好，先看清今天的局面";
  if (hour < 18) return "下午好，继续推进重要的事";
  return "晚上好，收束今天的进展";
}

function cleanTaskText(text) {
  return text
    .replace(/📅\s*\d{4}-\d{2}-\d{2}/g, "")
    .replace(/\s+\[due::\s*\d{4}-\d{2}-\d{2}\]/gi, "")
    .replace(/\s+due::\s*\d{4}-\d{2}-\d{2}/gi, "")
    .replace(/[🔺⏫🔼🔽⏬🔻]/gu, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function dueDateFromTask(text) {
  const match = text.match(/📅\s*(\d{4}-\d{2}-\d{2})|\[?due::\s*(\d{4}-\d{2}-\d{2})\]?/i);
  return match ? match[1] || match[2] : "";
}

function priorityFromTask(text) {
  if (text.includes("🔺")) return { rank: 0, icon: "🔺", label: "最高", explicit: true };
  if (text.includes("⏫")) return { rank: 1, icon: "⏫", label: "高", explicit: true };
  if (text.includes("🔼")) return { rank: 2, icon: "🔼", label: "中", explicit: true };
  if (text.includes("🔽")) return { rank: 4, icon: "🔽", label: "低", explicit: true };
  if (text.includes("⏬") || text.includes("🔻")) return { rank: 5, icon: "⏬", label: "最低", explicit: true };
  return { rank: 3, icon: "", label: "普通", explicit: false };
}

function taskRowsFromMarkdown(markdown, path) {
  return markdown
    .split(/\r?\n/)
    .map((line) => line.match(/^\s*-\s*\[([ xX-])\]\s*(.+?)\s*$/))
    .filter(Boolean)
    .filter((match) => !["x", "X"].includes(match[1]))
    .map((match) => {
      const priority = priorityFromTask(match[2]);
      return {
        path,
        text: cleanTaskText(match[2]),
        due: dueDateFromTask(match[2]),
        priorityRank: priority.rank,
        priorityIcon: priority.icon,
        priorityLabel: priority.label,
        hasPriority: priority.explicit,
      };
    })
    .filter((task) => task.text);
}

function sortTasks(tasks) {
  return tasks.sort(
    (a, b) =>
      a.priorityRank - b.priorityRank ||
      (a.due || "9999-99-99").localeCompare(b.due || "9999-99-99") ||
      a.text.localeCompare(b.text, "zh-CN"),
  );
}

function focusTasksFromRows(tasks, today, taskFolder) {
  return sortTasks(
    tasks.filter(
      (task) =>
        inFolder(task.path, taskFolder) ||
        task.hasPriority ||
        (task.due && task.due <= today),
    ),
  ).slice(0, 18);
}

function groupedTasks(tasks, today) {
  const groups = [
    { key: "overdue", title: "逾期", tasks: [] },
    { key: "today", title: "今天", tasks: [] },
    { key: "priority", title: "高优先级", tasks: [] },
    { key: "upcoming", title: "后续", tasks: [] },
    { key: "other", title: "其他", tasks: [] },
  ];

  tasks.forEach((task) => {
    if (task.due && task.due < today) groups[0].tasks.push(task);
    else if (task.due === today) groups[1].tasks.push(task);
    else if (task.priorityRank <= 2) groups[2].tasks.push(task);
    else if (task.due) groups[3].tasks.push(task);
    else groups[4].tasks.push(task);
  });

  return groups.filter((group) => group.tasks.length);
}

function stripFrontmatter(markdown) {
  return markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
}

class LimingDashboardView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.renderTimer = undefined;
  }

  getViewType() {
    return VIEW_TYPE;
  }

  getDisplayText() {
    return "LIMING Dashboard";
  }

  getIcon() {
    return "layout-dashboard";
  }

  async onOpen() {
    this.contentEl.addClass("liming-dashboard");
    await this.render();
  }

  async onClose() {
    if (this.renderTimer) window.clearTimeout(this.renderTimer);
  }

  scheduleRender() {
    if (this.renderTimer) window.clearTimeout(this.renderTimer);
    this.renderTimer = window.setTimeout(() => this.render(), 280);
  }

  create(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = String(text);
    return node;
  }

  createLink(path, label, className = "") {
    const node = this.create("button", `liming-link ${className}`.trim(), label);
    node.type = "button";
    node.addEventListener("click", () => this.plugin.openPath(path));
    return node;
  }

  createPanel(title, className = "") {
    const panel = this.create("section", `liming-panel ${className}`.trim());
    const header = this.create("div", "liming-panel-header");
    header.appendChild(this.create("h2", "", title));
    panel.appendChild(header);
    return panel;
  }

  appendNoteRows(panel, files, emptyText) {
    if (!files.length) {
      panel.appendChild(this.create("p", "liming-empty", emptyText));
      return;
    }
    const list = this.create("div", "liming-note-list");
    files.forEach((file) => {
      const row = this.create("div", "liming-note-row");
      const copy = this.create("div", "liming-note-copy");
      copy.append(
        this.createLink(file.path, file.basename),
        this.create("span", "", file.parent?.path || "根目录"),
      );
      row.append(copy, this.create("time", "", shortDateTime(file.stat.mtime)));
      list.appendChild(row);
    });
    panel.appendChild(list);
  }

  async render() {
    const data = await this.plugin.collectDashboardData();
    this.contentEl.empty();
    this.contentEl.addClass("liming-dashboard");
    const root = this.create("div", "liming-root");
    this.contentEl.appendChild(root);

    const hero = this.create("section", "liming-hero liming-animate");
    const copy = this.create("div", "liming-hero-copy");
    copy.append(
      this.create("p", "liming-kicker", data.displayDate),
      this.create("h1", "", greeting()),
      this.create("p", "", "你的笔记、项目和知识沉淀，都在这里汇合。"),
    );
    const heroSignal = this.create("div", "liming-hero-signal");
    [
      ["今日修改", data.todayModifiedCount],
      ["任务焦点", data.focusTaskCount],
      ["待整理", data.inboxCount],
    ].forEach(([label, value]) => {
      const item = this.create("div", "liming-hero-signal-item");
      item.append(
        this.create("span", "", label),
        this.create("strong", "", value),
      );
      heroSignal.appendChild(item);
    });
    const actions = this.create("div", "liming-actions");
    [
      ["任务总览", this.plugin.settings.taskOverviewPath],
      ["笔记总览", this.plugin.settings.overviewPath],
      ["今日笔记", `${this.plugin.settings.dailyNotesFolder}/${data.today}`],
      ["维护规则", this.plugin.settings.maintenanceRulesPath],
    ].forEach(([label, path]) => actions.appendChild(this.createLink(path, label, "liming-action")));
    const refresh = this.create("button", "liming-link liming-action", "刷新");
    refresh.type = "button";
    refresh.addEventListener("click", () => this.render());
    actions.appendChild(refresh);
    const heroAside = this.create("div", "liming-hero-aside");
    heroAside.append(heroSignal, actions);
    hero.append(copy, heroAside);
    root.appendChild(hero);

    const statGrid = this.create("section", "liming-stat-grid liming-animate");
    data.stats.forEach(([label, value, eyebrow], index) => {
      const card = this.create("div", `liming-stat-card is-stat-${index + 1}`);
      card.append(
        this.create("span", "liming-stat-eyebrow", eyebrow),
        this.create("strong", "", value),
        this.create("span", "", label),
      );
      statGrid.appendChild(card);
    });
    root.appendChild(statGrid);

    const countdown = this.create("section", "liming-countdown liming-animate");
    const countdownHeader = this.create("div", "liming-countdown-header");
    countdownHeader.append(
      this.create("h2", "", "倒数日"),
      this.create("span", "", "在设置中按行维护重要日期"),
    );
    countdown.appendChild(countdownHeader);
    if (!data.countdowns.length) {
      countdown.appendChild(this.create("p", "liming-empty", "还没有倒数日。打开设置 → LIMING Dashboard，添加你的第一个重要日期。"));
    } else {
      const countdownGrid = this.create("div", "liming-countdown-grid");
      data.countdowns.slice(0, 8).forEach((item) => {
        const state = item.days === 0 ? "today" : item.days < 0 ? "past" : "future";
        const card = this.create("article", `liming-countdown-card is-${state}`);
        const copy = this.create("div", "liming-countdown-copy");
        copy.append(
          this.create("strong", "", item.title),
          this.create("time", "", item.date),
        );
        if (item.note) copy.appendChild(this.create("span", "", item.note));
        const value = this.create("div", "liming-countdown-value");
        value.append(
          this.create("span", "", item.days === 0 ? "今天" : item.days > 0 ? "还有" : "已过去"),
          this.create("strong", "", item.days === 0 ? "NOW" : Math.abs(item.days)),
        );
        if (item.days !== 0) value.appendChild(this.create("span", "", "天"));
        card.append(copy, value);
        countdownGrid.appendChild(card);
      });
      countdown.appendChild(countdownGrid);
    }
    root.appendChild(countdown);

    const primary = this.create("div", "liming-grid liming-grid-primary liming-animate");
    const recent = this.createPanel("最近修改");
    this.appendNoteRows(recent, data.recentFiles, "还没有可展示的最近修改。");
    const trend = this.createPanel("近 7 天更新");
    trend.appendChild(this.renderTrend(data.trend, data.trendComposition, data.heatmap));
    primary.append(recent, trend);
    root.appendChild(primary);

    const secondary = this.create("div", "liming-grid liming-grid-secondary liming-animate");
    const tasks = this.createPanel("任务焦点");
    this.appendTasks(tasks, data.focusTaskGroups, data.diaryOpenTaskCount);
    const summary = this.createPanel("AI 每日摘要", "liming-summary");
    await this.appendSummary(summary, data.latestSummary, data.today);
    secondary.append(tasks, summary);
    root.appendChild(secondary);

    const tertiary = this.create("div", "liming-grid liming-grid-tertiary liming-animate");
    const projects = this.createPanel("进行中项目");
    this.appendNoteRows(projects, data.activeProjects, "暂无进行中的项目。");
    const wiki = this.createPanel("Wiki 动态");
    this.appendNoteRows(wiki, data.wikiFiles, "Wiki 正在等待第一篇页面。");
    const inbox = this.createPanel("待整理");
    this.appendNoteRows(inbox, data.inboxFiles, "收件箱目前是空的。");
    const review = this.createPanel("随机回顾");
    if (data.randomReview) {
      review.append(
        this.createLink(data.randomReview.path, data.randomReview.basename, "liming-review-link"),
        this.create("p", "liming-hint", `来自 ${data.randomReview.parent?.path || "根目录"} 的随机回顾。`),
      );
    } else {
      review.appendChild(this.create("p", "liming-empty", "随着 Wiki 页面逐步积累，这里会出现值得回看的内容。"));
    }
    tertiary.append(projects, wiki, inbox, review);
    root.appendChild(tertiary);

    const footer = this.create("footer", "liming-footer");
    footer.appendChild(this.create("span", "", `LIMING Dashboard ${PLUGIN_VERSION}`));
    [
      ["笔记总览", this.plugin.settings.overviewPath],
      ["任务总览", this.plugin.settings.taskOverviewPath],
      ["迁移映射", this.plugin.settings.migrationMapPath],
      ["更新日志", this.plugin.settings.changelogPath],
    ].forEach(([label, path]) => footer.appendChild(this.createLink(path, label)));
    root.appendChild(footer);
  }

  renderTrend(values, composition, heatmapValues) {
    const wrapper = this.create("div", "liming-trend");
    const total = values.reduce((sum, value) => sum + value.count, 0);
    const activeDays = values.filter((value) => value.count > 0).length;
    const summary = this.create("div", "liming-trend-summary");
    [
      ["本周修改", total, "篇"],
      ["活跃天数", activeDays, "天"],
    ].forEach(([label, value, unit]) => {
      const item = this.create("div", "liming-trend-summary-item");
      item.append(
        this.create("span", "", label),
        this.create("strong", "", value),
        this.create("small", "", unit),
      );
      summary.appendChild(item);
    });
    wrapper.appendChild(summary);

    const chart = this.create("div", "liming-trend-chart");
    const max = Math.max(1, ...values.map((value) => value.count));
    values.forEach((value, index) => {
      const column = this.create("div", "liming-trend-column");
      column.title = `${value.day}: ${value.count} 篇`;
      const track = this.create("span", "liming-trend-track");
      const bar = this.create("span", "liming-trend-bar");
      bar.style.setProperty("--bar-scale", Math.max(0.08, value.count / max));
      bar.style.setProperty("--bar-index", index);
      track.appendChild(bar);
      column.append(
        this.create("span", "liming-trend-value", value.count),
        track,
        this.create("span", "liming-trend-label", value.label),
      );
      chart.appendChild(column);
    });
    wrapper.appendChild(chart);

    const compositionBlock = this.create("div", "liming-composition");
    compositionBlock.appendChild(this.create("h3", "", "本周内容构成"));
    const compositionMax = Math.max(1, ...composition.map((item) => item.count));
    composition.forEach((item, index) => {
      const row = this.create("div", "liming-composition-row");
      const track = this.create("span", "liming-composition-track");
      const bar = this.create("span", "liming-composition-bar");
      bar.style.setProperty("--composition-scale", item.count / compositionMax);
      bar.style.setProperty("--composition-index", index);
      track.appendChild(bar);
      row.append(
        this.create("span", "liming-composition-label", item.label),
        track,
        this.create("strong", "", item.count),
      );
      compositionBlock.appendChild(row);
    });
    wrapper.appendChild(compositionBlock);

    const heatmapBlock = this.create("div", "liming-heatmap");
    const heatmapHeader = this.create("div", "liming-heatmap-header");
    heatmapHeader.append(
      this.create("h3", "", "最近 28 天活跃度"),
      this.create("span", "", "少"),
      ...[1, 2, 3, 4].map((level) => this.create("i", `is-level-${level}`)),
      this.create("span", "", "多"),
    );
    heatmapBlock.appendChild(heatmapHeader);
    const heatmapGrid = this.create("div", "liming-heatmap-grid");
    const heatmapMax = Math.max(1, ...heatmapValues.map((item) => item.count));
    heatmapValues.forEach((item, index) => {
      const intensity = item.count ? Math.max(1, Math.ceil((item.count / heatmapMax) * 4)) : 0;
      const cell = this.create("span", `liming-heatmap-cell is-level-${intensity}`);
      cell.title = `${item.day}: ${item.count} 篇修改`;
      cell.style.setProperty("--heatmap-index", index);
      heatmapGrid.appendChild(cell);
    });
    heatmapBlock.appendChild(heatmapGrid);
    wrapper.appendChild(heatmapBlock);
    return wrapper;
  }

  appendTasks(panel, taskGroups, diaryOpenTaskCount) {
    if (!taskGroups.length) {
      panel.appendChild(this.create("p", "liming-empty", "当前没有到期任务。"));
    } else {
      taskGroups.forEach((group) => {
        const block = this.create("section", `liming-task-group is-${group.key}`);
        const header = this.create("div", "liming-task-group-header");
        header.append(
          this.create("h3", "", group.title),
          this.create("span", "", `${group.tasks.length}`),
        );
        const list = this.create("ul", "liming-task-list");
        group.tasks.forEach((task) => {
          const item = this.create("li");
          const meta = this.create("span", "liming-task-meta");
          if (task.due) meta.appendChild(this.create("span", "liming-task-due", task.due));
          item.append(
            this.create("span", `liming-task-priority is-rank-${task.priorityRank}`, task.priorityIcon || "•"),
            this.create("span", "liming-task-text", task.text),
            meta,
            this.createLink(task.path, task.path.split("/").pop().replace(/\.md$/, ""), "liming-task-source"),
          );
          item.title = `优先级：${task.priorityLabel}${task.due ? ` · 到期：${task.due}` : ""}`;
          list.appendChild(item);
        });
        block.append(header, list);
        panel.appendChild(block);
      });
    }
    if (diaryOpenTaskCount) {
      panel.appendChild(this.create("p", "liming-hint", `日记中另有 ${diaryOpenTaskCount} 条未完成任务。插件只统计数量，不读取日记正文。`));
    }
    const hint = this.create("p", "liming-hint");
    hint.append("完整清单：", this.createLink(this.plugin.settings.taskOverviewPath, "任务总览"));
    panel.appendChild(hint);
  }

  async appendSummary(panel, file, today) {
    if (!file) {
      panel.appendChild(this.create("p", "liming-empty", "尚未生成摘要。每天 09:00 的自动任务会在这里写入一份简报。"));
      return;
    }
    const label = file.basename === today ? "今日摘要" : `最近摘要 · ${file.basename}`;
    panel.appendChild(this.create("span", "liming-summary-badge", label));
    const content = this.create("div", "liming-summary-content");
    const markdown = stripFrontmatter(await this.app.vault.cachedRead(file));
    await MarkdownRenderer.render(this.app, markdown, content, file.path, this);
    panel.appendChild(content);
    const hint = this.create("p", "liming-hint");
    hint.append("完整内容：", this.createLink(file.path, file.basename));
    panel.appendChild(hint);
  }
}

class LimingDashboardSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  addPathSetting(containerEl, key, name, desc) {
    new Setting(containerEl)
      .setName(name)
      .setDesc(desc)
      .addText((text) =>
        text
          .setPlaceholder(DEFAULT_SETTINGS[key])
          .setValue(this.plugin.settings[key])
          .onChange(async (value) => {
            this.plugin.settings[key] = normalizeFolder(value) || DEFAULT_SETTINGS[key];
            await this.plugin.saveSettings();
            this.plugin.refreshViews();
          }),
      );
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "LIMING Dashboard" });

    new Setting(containerEl)
      .setName("启动时打开看板")
      .setDesc("保留现有标签页，并在新的标签页中打开原生看板。")
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.openOnStartup)
          .onChange(async (value) => {
            this.plugin.settings.openOnStartup = value;
            await this.plugin.saveSettings();
          }),
      );

    containerEl.createEl("h3", { text: "目录" });
    this.addPathSetting(containerEl, "summaryFolder", "每日摘要目录", "用于显示每天 09:00 自动生成的摘要。");
    this.addPathSetting(containerEl, "dailyNotesFolder", "日记目录", "用于打开今日笔记，并统计其中的未完成任务数量。");
    this.addPathSetting(containerEl, "taskFolder", "任务目录", "用于识别完整任务清单与任务焦点。");
    this.addPathSetting(containerEl, "wikiFolder", "Wiki 目录", "用于统计 Wiki 页面、Wiki 动态和随机回顾。");
    this.addPathSetting(containerEl, "projectsFolder", "项目目录", "用于本周内容构成。");
    this.addPathSetting(containerEl, "activeProjectsFolder", "进行中项目目录", "用于首页的进行中项目列表。");
    this.addPathSetting(containerEl, "domainsFolder", "领域目录", "用于本周内容构成和随机回顾。");
    this.addPathSetting(containerEl, "inboxFolder", "收件箱目录", "用于待整理列表和收件箱统计。");
    this.addPathSetting(containerEl, "resourcesFolder", "资料库目录", "用于本周内容构成。");

    containerEl.createEl("h3", { text: "入口" });
    this.addPathSetting(containerEl, "overviewPath", "笔记总览入口", "看板按钮打开的总览文件或 Base。");
    this.addPathSetting(containerEl, "taskOverviewPath", "任务总览入口", "任务区底部和按钮打开的完整任务清单。");
    this.addPathSetting(containerEl, "maintenanceRulesPath", "维护规则入口", "看板顶部的维护规则按钮。");
    this.addPathSetting(containerEl, "migrationMapPath", "迁移映射入口", "页脚中的迁移映射按钮。");
    this.addPathSetting(containerEl, "changelogPath", "更新日志入口", "页脚中的更新日志按钮。");

    containerEl.createEl("h3", { text: "隐私与排除" });
    new Setting(containerEl)
      .setName("排除路径")
      .setDesc("每行一个文件或目录；这些内容不会进入首页统计、列表和任务扫描。")
      .addTextArea((text) => {
        text
          .setPlaceholder("My api.md")
          .setValue(this.plugin.settings.excludedPathsText)
          .onChange(async (value) => {
            this.plugin.settings.excludedPathsText = value;
            await this.plugin.saveSettings();
            this.plugin.refreshViews();
          });
        text.inputEl.rows = 4;
        text.inputEl.cols = 42;
      });

    containerEl.createEl("h3", { text: "倒数日" });

    new Setting(containerEl)
      .setName("倒数日")
      .setDesc("每行一个事件，格式：名称 | YYYY-MM-DD | 可选备注。示例：六级考试 | 2026-06-13 | 冲刺阶段")
      .addTextArea((text) => {
        text
          .setPlaceholder("重要日期 | 2026-12-31 | 可选备注")
          .setValue(this.plugin.settings.countdownsText)
          .onChange(async (value) => {
            this.plugin.settings.countdownsText = value;
            await this.plugin.saveSettings();
            this.plugin.refreshViews();
          });
        text.inputEl.rows = 6;
        text.inputEl.cols = 42;
      });
  }
}

module.exports = class LimingDashboardPlugin extends Plugin {
  async onload() {
    await this.loadSettings();
    this.registerView(VIEW_TYPE, (leaf) => new LimingDashboardView(leaf, this));
    this.addRibbonIcon("layout-dashboard", "打开 LIMING Dashboard", () => this.activateView());
    this.addCommand({
      id: "open-dashboard",
      name: "打开看板",
      callback: () => this.activateView(),
    });
    this.addCommand({
      id: "refresh-dashboard",
      name: "刷新看板",
      callback: () => this.refreshViews(),
    });
    this.addSettingTab(new LimingDashboardSettingTab(this.app, this));

    const refresh = () => this.refreshViews();
    this.registerEvent(this.app.vault.on("create", refresh));
    this.registerEvent(this.app.vault.on("modify", refresh));
    this.registerEvent(this.app.vault.on("delete", refresh));
    this.registerEvent(this.app.vault.on("rename", refresh));
    this.registerEvent(this.app.metadataCache.on("changed", refresh));

    this.app.workspace.onLayoutReady(() => {
      if (this.settings.openOnStartup) this.activateView();
    });
  }

  onunload() {
    this.app.workspace.detachLeavesOfType(VIEW_TYPE);
  }

  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
    [
      "summaryFolder",
      "dailyNotesFolder",
      "taskFolder",
      "wikiFolder",
      "projectsFolder",
      "activeProjectsFolder",
      "domainsFolder",
      "inboxFolder",
      "resourcesFolder",
      "overviewPath",
      "taskOverviewPath",
      "maintenanceRulesPath",
      "migrationMapPath",
      "changelogPath",
    ].forEach((key) => {
      this.settings[key] = normalizeFolder(this.settings[key]) || DEFAULT_SETTINGS[key];
    });
    this.settings.excludedPathsText = String(this.settings.excludedPathsText || DEFAULT_SETTINGS.excludedPathsText);
    this.settings.countdownsText = String(this.settings.countdownsText || "");
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }

  async activateView() {
    let leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE)[0];
    if (!leaf) {
      leaf = this.app.workspace.getLeaf("tab");
      await leaf.setViewState({ type: VIEW_TYPE, active: true });
    }
    this.app.workspace.revealLeaf(leaf);
  }

  refreshViews() {
    this.app.workspace.getLeavesOfType(VIEW_TYPE).forEach((leaf) => leaf.view.scheduleRender());
  }

  async openPath(path) {
    const normalized = String(path || "").replace(/^\/+/, "");
    let target =
      this.app.vault.getAbstractFileByPath(normalized) ||
      this.app.vault.getAbstractFileByPath(`${normalized}.md`) ||
      this.app.vault.getAbstractFileByPath(`${normalized}.base`);

    if (!target && inFolder(normalized, this.settings.dailyNotesFolder)) {
      const markdownPath = normalized.endsWith(".md") ? normalized : `${normalized}.md`;
      try {
        target = await this.app.vault.create(markdownPath, `# ${localDay()}\n`);
      } catch (error) {
        new Notice(`无法创建今日笔记：${error.message}`);
        return;
      }
    }

    if (!(target instanceof TFile)) {
      new Notice(`未找到文件：${normalized}`);
      return;
    }
    await this.app.workspace.getLeaf("tab").openFile(target);
  }

  shouldExclude(path) {
    const excluded = pathListFromText(this.settings.excludedPathsText);
    return (
      isInPathList(path, excluded) ||
      inFolder(path, this.settings.summaryFolder) ||
      isHiddenPath(path)
    );
  }

  openTaskCount(file) {
    const cache = this.app.metadataCache.getFileCache(file);
    return (cache?.listItems || []).filter(
      (item) => typeof item.task === "string" && !["x", "X"].includes(item.task),
    ).length;
  }

  async collectFocusTasks(files) {
    const sources = files;
    const today = localDay();
    const tasks = [];
    for (const file of sources) {
      const markdown = await this.app.vault.cachedRead(file);
      tasks.push(...taskRowsFromMarkdown(markdown, file.path));
    }
    return focusTasksFromRows(tasks, today, this.settings.taskFolder);
  }

  async collectDashboardData() {
    const allMarkdown = this.app.vault.getMarkdownFiles();
    const files = allMarkdown.filter((file) => !this.shouldExclude(file.path));
    const today = localDay();
    const summaryFiles = allMarkdown
      .filter((file) => inFolder(file.path, this.settings.summaryFolder))
      .sort((a, b) => b.basename.localeCompare(a.basename));
    const diaryFiles = files.filter((file) => inFolder(file.path, this.settings.dailyNotesFolder));
    const openTaskCount = files.reduce((total, file) => total + this.openTaskCount(file), 0);
    const diaryOpenTaskCount = diaryFiles.reduce((total, file) => total + this.openTaskCount(file), 0);
    const recentFiles = files
      .filter((file) => file.path !== "00 系统/首页.md")
      .sort((a, b) => b.stat.mtime - a.stat.mtime)
      .slice(0, 12);
    const wikiFiles = files
      .filter((file) => inFolder(file.path, this.settings.wikiFolder))
      .sort((a, b) => b.stat.mtime - a.stat.mtime)
      .slice(0, 6);
    const activeProjects = files
      .filter((file) => inFolder(file.path, this.settings.activeProjectsFolder))
      .sort((a, b) => b.stat.mtime - a.stat.mtime)
      .slice(0, 6);
    const inboxFiles = files
      .filter((file) => inFolder(file.path, this.settings.inboxFolder))
      .sort((a, b) => b.stat.mtime - a.stat.mtime)
      .slice(0, 6);
    const randomCandidates = files.filter(
      (file) =>
        (inFolder(file.path, this.settings.wikiFolder) || inFolder(file.path, this.settings.domainsFolder)) &&
        !file.basename.startsWith("MOC -"),
    );

    const trend = Array.from({ length: 7 }, (_, index) => {
      const date = new Date();
      date.setHours(0, 0, 0, 0);
      date.setDate(date.getDate() - (6 - index));
      const day = localDay(date);
      return {
        day,
        label: ["日", "一", "二", "三", "四", "五", "六"][date.getDay()],
        count: files.filter((file) => localDay(new Date(file.stat.mtime)) === day).length,
      };
    });
    const heatmap = Array.from({ length: 28 }, (_, index) => {
      const date = new Date();
      date.setHours(0, 0, 0, 0);
      date.setDate(date.getDate() - (27 - index));
      const day = localDay(date);
      return {
        day,
        count: files.filter((file) => localDay(new Date(file.stat.mtime)) === day).length,
      };
    });
    const weekDays = new Set(trend.map((item) => item.day));
    const weekFiles = files.filter((file) => weekDays.has(localDay(new Date(file.stat.mtime))));
    const trendComposition = [
      ["Wiki", this.settings.wikiFolder],
      ["项目", this.settings.projectsFolder],
      ["领域", this.settings.domainsFolder],
      ["收件箱", this.settings.inboxFolder],
      ["资料库", this.settings.resourcesFolder],
    ].map(([label, folder]) => ({
      label,
      count: weekFiles.filter((file) => inFolder(file.path, folder)).length,
    }));
    const classified = trendComposition.reduce((sum, item) => sum + item.count, 0);
    trendComposition.push({ label: "其他", count: weekFiles.length - classified });
    const focusTasks = await this.collectFocusTasks(files);

    return {
      today,
      displayDate: new Intl.DateTimeFormat("zh-CN", {
        year: "numeric",
        month: "long",
        day: "numeric",
        weekday: "long",
      }).format(new Date()),
      stats: [
        ["全部笔记", files.length, "MD"],
        ["今日修改", files.filter((file) => localDay(new Date(file.stat.mtime)) === today).length, "24H"],
        ["Wiki 页面", files.filter((file) => inFolder(file.path, this.settings.wikiFolder)).length, "WIKI"],
        ["进行中项目", files.filter((file) => inFolder(file.path, this.settings.activeProjectsFolder)).length, "ACTIVE"],
        ["未完成任务", openTaskCount, "TODO"],
        ["收件箱", files.filter((file) => inFolder(file.path, this.settings.inboxFolder)).length, "INBOX"],
      ],
      recentFiles,
      trend,
      trendComposition,
      heatmap,
      focusTasks,
      focusTaskGroups: groupedTasks(focusTasks, today),
      focusTaskCount: focusTasks.length,
      diaryOpenTaskCount,
      latestSummary: summaryFiles[0],
      countdowns: countdownRows(this.settings.countdownsText, today),
      activeProjects,
      wikiFiles,
      inboxFiles,
      inboxCount: files.filter((file) => inFolder(file.path, this.settings.inboxFolder)).length,
      todayModifiedCount: files.filter((file) => localDay(new Date(file.stat.mtime)) === today).length,
      randomReview: randomCandidates[Math.floor(Math.random() * randomCandidates.length)],
    };
  }
};
