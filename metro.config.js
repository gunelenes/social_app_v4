// Expo'nun varsayılan Metro ayarları + admin-panel klasörünü (ayrı bir Next.js
// uygulaması) paketleyicinin dışında tut.
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
const existing = config.resolver.blockList;
config.resolver.blockList = [
  ...(Array.isArray(existing) ? existing : existing ? [existing] : []),
  /[/\\]admin-panel[/\\].*/,
];

module.exports = config;
