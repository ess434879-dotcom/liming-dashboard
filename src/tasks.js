const { inFolder } = require("./paths");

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

module.exports = {
  focusTasksFromRows,
  groupedTasks,
  taskRowsFromMarkdown,
};
