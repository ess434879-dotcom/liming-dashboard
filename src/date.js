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

module.exports = {
  countdownRows,
  greeting,
  localDay,
  shortDateTime,
};
