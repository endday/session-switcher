import { build } from "esbuild";
import { cp, mkdir, readdir, rm } from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const rootDir = path.resolve(__dirname, "..");
const distDir = path.join(rootDir, "dist");
const popupDist = path.join(distDir, "popup");
const popupSrc = path.join(rootDir, "src", "popup");
const contentDist = path.join(distDir, "content");
const assetsDir = path.join(rootDir, "src", "assets");

const target = process.argv[2];
if (!["firefox", "chrome"].includes(target)) {
  console.error("⚠️  请指定构建目标：'firefox' 或 'chrome'");
  process.exit(1);
}

const esbuildTarget = target === "firefox" ? "firefox109" : "chrome120";

console.log(`Building Session Switcher Extension for ${target}...`);

await rm(distDir, { recursive: true, force: true });
await mkdir(path.join(distDir, "background"), { recursive: true });
await mkdir(popupDist, { recursive: true });
await mkdir(contentDist, { recursive: true });

console.log("Compiling TypeScript with esbuild...");
await build({
  entryPoints: ["src/background/index.ts"],
  bundle: true,
  outfile: path.join(distDir, "background", "index.js"),
  platform: "browser",
  target: esbuildTarget,
  format: "iife",
  globalName: "SessionSwitcher",
  minify: false,
  sourcemap: false,
});

await build({
  entryPoints: ["src/popup/index.ts"],
  bundle: true,
  outfile: path.join(distDir, "popup", "index.js"),
  platform: "browser",
  target: esbuildTarget,
  format: "iife",
  minify: false,
  sourcemap: false,
});

await build({
  entryPoints: ["src/content/index.ts"],
  bundle: true,
  outfile: path.join(contentDist, "index.js"),
  platform: "browser",
  target: esbuildTarget,
  format: "iife",
  minify: false,
  sourcemap: false,
});

console.log("Copying manifest...");
const manifestSrc =
  target === "firefox"
    ? path.join(rootDir, "src", "manifest.firefox.json")
    : path.join(rootDir, "src", "manifest.chrome.json");
await cp(manifestSrc, path.join(distDir, "manifest.json"));

console.log("Copying popup static files...");
const popupFiles = await readdir(popupSrc);
for (const file of popupFiles) {
  if (file.endsWith(".html") || file.endsWith(".css")) {
    await cp(path.join(popupSrc, file), path.join(popupDist, file));
  }
}

try {
  await cp(assetsDir, path.join(distDir, "assets"), { recursive: true });
} catch {
  console.log("ℹ️  未找到 icons/assets 目录，跳过拷贝");
}

console.log("✅ Build complete! dist/ 就绪，可加载为 unpacked extension。");
