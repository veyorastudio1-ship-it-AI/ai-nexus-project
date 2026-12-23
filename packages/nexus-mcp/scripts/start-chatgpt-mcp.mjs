import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const pkgRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(pkgRoot, "..", "..");
const distHttpPath = path.join(pkgRoot, "dist", "http.js");
const TUNNEL_URL_RE = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;

function parsePortArg() {
  const args = process.argv.slice(2);
  let cliPort;
  let cliCloudflared;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--port" && args[i + 1]) {
      const n = Number(args[i + 1]);
      if (Number.isInteger(n) && n >= 1024 && n <= 65535) cliPort = n;
      i += 1;
    } else if (args[i] === "--cloudflared" && args[i + 1]) {
      cliCloudflared = args[i + 1];
      i += 1;
    }
  }
  return { cliPort, cliCloudflared };
}

function readConfiguredPort() {
  const envPath = process.env.AI_NEXUS_HTTP_CONFIG_PATH?.trim();
  const candidates = [];
  if (envPath) candidates.push(envPath);
  if (process.platform === "win32" && process.env.APPDATA) {
    candidates.push(path.join(process.env.APPDATA, "org.ainexus.desktop", "mcp-http.json"));
  } else if (process.platform === "darwin") {
    candidates.push(
      path.join(os.homedir(), "Library", "Application Support", "org.ainexus.desktop", "mcp-http.json")
    );
  } else {
    const xdg = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
    candidates.push(path.join(xdg, "org.ainexus.desktop", "mcp-http.json"));
  }
  for (const file of candidates) {
    try {
      if (!fs.existsSync(file)) continue;
      const cfg = JSON.parse(fs.readFileSync(file, "utf8"));
      const port = Number(cfg?.port);
      if (Number.isInteger(port) && port >= 1024 && port <= 65535) return port;
    } catch {
      // Fallback to default port
    }
  }
  return 39120;
}

function findCloudflared(cliPath) {
  const exeName = process.platform === "win32" ? "cloudflared.exe" : "cloudflared";
  const candidates = [
    cliPath,
    process.env.CLOUDFLARED_PATH,
    path.join(repoRoot, "..", "tools", exeName),
    path.join(repoRoot, "tools", exeName),
    path.join(pkgRoot, "tools", exeName),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  const probe = spawnSync(exeName, ["--version"], { stdio: "ignore" });
  if (probe.status === 0) return exeName;
  return null;
}

function copyToClipboard(text) {
  try {
    const cmd = process.platform === "win32" ? "clip" : process.platform === "darwin" ? "pbcopy" : "xclip";
    const args = cmd === "xclip" ? ["-selection", "clipboard"] : [];
    const res = spawnSync(cmd, args, { input: text, stdio: ["pipe", "ignore", "ignore"] });
    return res.status === 0;
  } catch {
    return false;
  }
}

function ensureBuilt() {
  if (fs.existsSync(distHttpPath)) return true;
  console.log("[ai-nexus] Building nexus-mcp dist/ first...");
  const buildScript = path.join(pkgRoot, "scripts", "build.mjs");
  const res = spawnSync(process.execPath, [buildScript], { cwd: pkgRoot, stdio: "inherit" });
  return res.status === 0 && fs.existsSync(distHttpPath);
}

const { cliPort, cliCloudflared } = parsePortArg();
const port = cliPort ?? readConfiguredPort();
const cloudflared = findCloudflared(cliCloudflared);

if (!cloudflared) {
  const targetDir = path.join(repoRoot, "..", "tools");
  console.error("\n[ai-nexus] cloudflared not found.");
  console.error("Download the official binary from:");
  console.error("  https://github.com/cloudflare/cloudflared/releases/latest");
  console.error(
    process.platform === "win32"
      ? `Save it as: ${path.join(targetDir, "cloudflared.exe")}`
      : `Install it in PATH or save it as: ${path.join(targetDir, "cloudflared")}`
  );
  console.error("Then run this launcher again.\n");
  process.exit(1);
}

if (!ensureBuilt()) {
  console.error("\n[ai-nexus] Could not build dist/http.js. Check Node.js >= 22.6 and retry.\n");
  process.exit(1);
}

console.log(`[ai-nexus] Starting Cloudflare Quick Tunnel (http://127.0.0.1:${port})...`);
console.log("[ai-nexus] Waiting for your temporary HTTPS URL...\n");

let mcpProc = null;
let shuttingDown = false;
let tunnelUrl = "";

const cfProc = spawn(
  cloudflared,
  ["tunnel", "--protocol", "http2", "--url", `http://127.0.0.1:${port}`],
  { stdio: ["ignore", "pipe", "pipe"] }
);

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log("\n[ai-nexus] Stopping MCP server and Cloudflare Tunnel...");
  if (mcpProc && !mcpProc.killed) mcpProc.kill("SIGTERM");
  if (cfProc && !cfProc.killed) cfProc.kill("SIGTERM");
  setTimeout(() => process.exit(exitCode), 400);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

function startMcpServer(publicOrigin) {
  const mcpUrl = `${publicOrigin}/mcp`;
  const copied = copyToClipboard(mcpUrl);

  mcpProc = spawn(
    process.execPath,
    [distHttpPath, "--port", String(port), "--public-url", publicOrigin],
    { cwd: pkgRoot, stdio: "inherit" }
  );

  mcpProc.on("exit", (code) => {
    if (!shuttingDown) {
      console.error(`[ai-nexus] MCP HTTP server exited (code ${code ?? "unknown"}).`);
      shutdown(code ?? 1);
    }
  });

  console.log("==============================================================");
  console.log("  AI Nexus ChatGPT Web MCP is ready (local, free, OAuth 2.1)");
  console.log("--------------------------------------------------------------");
  console.log(`  MCP Server URL : ${mcpUrl}${copied ? "  (COPIED!)" : ""}`);
  console.log("  Authentication : OAuth");
  console.log("  Allowed Origin : https://chatgpt.com  (set in AI Nexus app)");
  console.log("--------------------------------------------------------------");
  console.log("  1. Paste the URL above into ChatGPT -> Custom MCP Server.");
  console.log("  2. Paste your AI Nexus Bearer token on the consent page.");
  console.log("  3. Click Authorize once. Keep this window open while chatting.");
  console.log("  Press Ctrl+C to stop both the tunnel and MCP server.");
  console.log("==============================================================\n");
}

function handleTunnelChunk(chunk) {
  const text = chunk.toString("utf8");
  if (!tunnelUrl) {
    const match = text.match(TUNNEL_URL_RE);
    if (match) {
      tunnelUrl = match[0].toLowerCase();
      startMcpServer(tunnelUrl);
    }
  }
}

cfProc.stdout.on("data", handleTunnelChunk);
cfProc.stderr.on("data", handleTunnelChunk);

cfProc.on("error", (err) => {
  console.error(`[ai-nexus] Failed to start cloudflared: ${err.message}`);
  shutdown(1);
});

cfProc.on("exit", (code) => {
  if (!shuttingDown) {
    console.error(`[ai-nexus] Cloudflare Tunnel exited (code ${code ?? "unknown"}).`);
    shutdown(code ?? 1);
  }
});
