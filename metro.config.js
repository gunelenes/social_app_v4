// Expo'nun varsayılan Metro ayarları + admin-panel klasörünü (ayrı bir Next.js
// uygulaması) paketleyicinin dışında tut.
const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
const existing = config.resolver.blockList;
config.resolver.blockList = [
  ...(Array.isArray(existing) ? existing : existing ? [existing] : []),
  /[/\\]admin-panel[/\\].*/,
  // Cloud Functions (sunucu kodu), uygulamaya paketlenmez. Yalnızca kökteki
  // functions/ klasörü engellenir; node_modules/@firebase/functions etkilenmemeli.
  new RegExp(
    "^" + path.resolve(__dirname, "functions").replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[/\\\\].*"
  ),
];

module.exports = config;
