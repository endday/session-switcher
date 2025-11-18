import { spawn } from "child_process";
import { existsSync } from "fs";
import path from "path";

const chromeCandidates = [
  process.env.CHROME_BIN,
  process.env.CHROMIUM_BIN,
  "C:\\\\Program Files\\\\Google\\\\Chrome\\\\Application\\\\chrome.exe",
  "C:\\\\Program Files (x86)\\\\Google\\\\Chrome\\\\Application\\\\chrome.exe",
  process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, "Google", "Chrome", "Application", "chrome.exe")
    : undefined,
].filter(Boolean);

const chromeBinary = chromeCandidates.find((p) => existsSync(p));

if (!chromeBinary) {
  console.error("未找到 Chrome，可通过环境变量 CHROME_BIN 指定路径（例如 C:\\\\Program Files\\\\Google\\\\Chrome\\\\Application\\\\chrome.exe）。");
  process.exit(1);
}

const isWin = process.platform === "win32";
const npmCmd = isWin ? "npm.cmd" : "npm";
const npxCmd = isWin ? "npx.cmd" : "npx";

const run = (cmd, args) =>
  new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: "inherit", shell: true });
    child.on("exit", (code) => {
      if (code === 0) resolve(0);
      else reject(new Error(`${cmd} ${args.join(" ")} failed with code ${code}`));
    });
    child.on("error", reject);
  });

await run(npmCmd, ["run", "build:chrome"]);
const chromiumArg = isWin ? `--chromium-binary="${chromeBinary}"` : `--chromium-binary=${chromeBinary}`;
await run(npxCmd, ["web-ext", "run", "--source-dir=dist", "--target=chromium", chromiumArg]);
