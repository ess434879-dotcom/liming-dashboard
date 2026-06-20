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

module.exports = {
  inFolder,
  isHiddenPath,
  isInPathList,
  normalizeFolder,
  pathListFromText,
};
