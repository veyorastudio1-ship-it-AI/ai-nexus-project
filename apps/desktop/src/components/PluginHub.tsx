import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Monitor,
  ExternalLink,
  Play,
  Plug,
  RefreshCw,
  Square,
  Save,
  ShieldCheck,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import type { McpHandoff, Project } from "../lib/database";
import { getProjectContext } from "../lib/database";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  getChatGptTunnelStatus,
  startChatGptTunnel,
  stopChatGptTunnel,
  type ChatGptTunnelStatus,
  type McpAllowlist,
  type McpAuditEntry,
  type McpConfigPaths,
  type McpHttpConfig,
} from "../lib/mcp";
import type { TranslationKey } from "../i18n";

type PluginTab = "connectors" | "permissions" | "handoffs" | "activity";

interface PluginHubProps {
  t: (key: TranslationKey) => string;
  projects: Project[];
  mcpAllowlist: McpAllowlist;
  setMcpAllowlist: React.Dispatch<React.SetStateAction<McpAllowlist>>;
  mcpPaths: McpConfigPaths | null;
  mcpSaving: boolean;
  mcpMessage: string;
  mcpError: string;
  onSavePermissions: () => Promise<void>;
  onToggleProject: (projectId: string) => void;
  mcpHandoffs: McpHandoff[];
  mcpAuditLogs: McpAuditEntry[];
  mcpApplyContextIds: Record<string, boolean>;
  setMcpApplyContextIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  mcpHandoffMessage: string;
  mcpHandoffError: string;
  onRefreshActivity: () => Promise<void>;
  onApproveHandoff: (handoffId: string) => Promise<void>;
  onRejectHandoff: (handoffId: string) => Promise<void>;
  onDeleteHandoff: (handoffId: string) => Promise<void>;
  onClearAuditLogs: () => Promise<void>;
  mcpAuditMessage: string;
  mcpHttpConfig: McpHttpConfig;
  setMcpHttpConfig: React.Dispatch<React.SetStateAction<McpHttpConfig>>;
  mcpHttpOriginsText: string;
  setMcpHttpOriginsText: React.Dispatch<React.SetStateAction<string>>;
  mcpHttpShowToken: boolean;
  setMcpHttpShowToken: React.Dispatch<React.SetStateAction<boolean>>;
  mcpHttpTokenCopied: boolean;
  mcpHttpSaving: boolean;
  mcpHttpMessage: string;
  mcpHttpError: string;
  onGenerateHttpToken: () => void;
  onCopyHttpToken: () => Promise<void>;
  onSaveHttpConfig: () => Promise<void>;
}

function buildStdioSnippet(): string {
  return JSON.stringify(
    {
      mcpServers: {
        "ai-nexus": {
          command: "node",
          args: ["<REPO_PATH>\\packages\\nexus-mcp\\src\\index.ts"],
        },
      },
    },
    null,
    2
  );
}

function buildVsCodeSnippet(): string {
  return JSON.stringify(
    {
      servers: {
        "ai-nexus": {
          type: "stdio",
          command: "node",
          args: ["<REPO_PATH>\\packages\\nexus-mcp\\src\\index.ts"],
        },
      },
    },
    null,
    2
  );
}

function formatHandoffPrompt(handoff: McpHandoff, projectName: string): string {
  const lines = [
    `# Handoff: ${handoff.title}`,
    `- Project: ${projectName}`,
    `- From: ${handoff.source_ai || "External AI"}`,
    `- To: ${handoff.destination_ai || "Next AI"}`,
    "",
  ];
  if (handoff.objective) lines.push("## Objective", handoff.objective, "");
  if (handoff.context) lines.push("## Context", handoff.context, "");
  if (handoff.instructions) lines.push("## Instructions", handoff.instructions, "");
  if (handoff.constraints) lines.push("## Constraints", handoff.constraints, "");
  if (handoff.progress) lines.push("## Progress", handoff.progress, "");
  if (handoff.next_action) lines.push("## Next Action", handoff.next_action, "");
  return lines.join("\n").trim();
}

export default function PluginHub(props: PluginHubProps) {
  const {
    t,
    projects,
    mcpAllowlist,
    setMcpAllowlist,
    mcpPaths,
    mcpSaving,
    mcpMessage,
    mcpError,
    onSavePermissions,
    onToggleProject,
    mcpHandoffs,
    mcpAuditLogs,
    mcpApplyContextIds,
    setMcpApplyContextIds,
    mcpHandoffMessage,
    mcpHandoffError,
    onRefreshActivity,
    onApproveHandoff,
    onRejectHandoff,
    onDeleteHandoff,
    onClearAuditLogs,
    mcpAuditMessage,
    mcpHttpConfig,
    setMcpHttpConfig,
    mcpHttpOriginsText,
    setMcpHttpOriginsText,
    mcpHttpShowToken,
    setMcpHttpShowToken,
    mcpHttpTokenCopied,
    mcpHttpSaving,
    mcpHttpMessage,
    mcpHttpError,
    onGenerateHttpToken,
    onCopyHttpToken,
    onSaveHttpConfig,
  } = props;

  const [tab, setTab] = useState<PluginTab>("connectors");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [tunnelStatus, setTunnelStatus] = useState<ChatGptTunnelStatus | null>(null);
  const [tunnelBusy, setTunnelBusy] = useState(false);
  const [tunnelActionError, setTunnelActionError] = useState("");
  const [tunnelUrlCopied, setTunnelUrlCopied] = useState(false);

  useEffect(() => {
    if (tab !== "activity") return;
    let active = true;
    async function refreshTunnel() {
      try {
        const next = await getChatGptTunnelStatus();
        if (active) setTunnelStatus(next);
      } catch {
        // Ignore outside Tauri runtime
      }
    }
    void refreshTunnel();
    const timer = window.setInterval(() => {
      void refreshTunnel();
    }, 1500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [tab]);

  const hasChatGptOrigin = mcpHttpOriginsText
    .split(",")
    .map((item) => item.trim().replace(/\/+$/, "").toLowerCase())
    .includes("https://chatgpt.com");

  function handleAddChatGptOrigin() {
    const existing = mcpHttpOriginsText
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    if (!existing.some((o) => o.replace(/\/+$/, "").toLowerCase() === "https://chatgpt.com")) {
      setMcpHttpOriginsText([...existing, "https://chatgpt.com"].join(", "));
    }
  }

  async function handleStartTunnel() {
    setTunnelBusy(true);
    setTunnelActionError("");
    try {
      const next = await startChatGptTunnel();
      setTunnelStatus(next);
    } catch (error) {
      setTunnelActionError(error instanceof Error ? error.message : String(error));
    } finally {
      setTunnelBusy(false);
    }
  }

  async function handleStopTunnel() {
    setTunnelBusy(true);
    setTunnelActionError("");
    try {
      const next = await stopChatGptTunnel();
      setTunnelStatus(next);
    } catch (error) {
      setTunnelActionError(error instanceof Error ? error.message : String(error));
    } finally {
      setTunnelBusy(false);
    }
  }

  async function handleCopyTunnelUrl() {
    if (!tunnelStatus?.mcpUrl) return;
    try {
      await navigator.clipboard.writeText(tunnelStatus.mcpUrl);
      setTunnelUrlCopied(true);
      window.setTimeout(() => setTunnelUrlCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  }
  const [quickProjectId, setQuickProjectId] = useState<string>("");
  const [quickCopyStatus, setQuickCopyStatus] = useState("");

  const allowedCount = mcpAllowlist.allowedProjectIds.length;
  const pendingCount = mcpHandoffs.filter((h) => h.status === "pending").length;
  const stdioSnippet = buildStdioSnippet();
  const vsCodeSnippet = buildVsCodeSnippet();
  const httpStartCmd = `npm --prefix <REPO_PATH>\\packages\\nexus-mcp run start:http`;

  async function copyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      // Ignore clipboard failures in restricted environments
    }
  }

  async function handleCopyProjectPrompt() {
    const targetId = quickProjectId || projects[0]?.id;
    if (!targetId) return;
    const project = projects.find((p) => p.id === targetId);
    if (!project) return;
    setQuickCopyStatus("");
    try {
      const ctx = await getProjectContext(project.id);
      const lines = [
        `# Project Context: ${project.name}`,
        project.description ? `Description: ${project.description}` : "",
        "",
        ctx?.objective ? `## Objective\n${ctx.objective}` : "",
        ctx?.background ? `## Background\n${ctx.background}` : "",
        ctx?.instructions ? `## Instructions\n${ctx.instructions}` : "",
        "",
        "Please continue working on this project based on the context above.",
      ].filter((line) => line !== undefined);
      await navigator.clipboard.writeText(lines.join("\n").trim());
      setCopiedKey("quick-prompt");
      setQuickCopyStatus(t("plugins.quickPromptCopied"));
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === "quick-prompt" ? null : prev));
      }, 2200);
    } catch {
      setQuickCopyStatus(t("plugins.quickPromptError"));
    }
  }

  return (
    <section className="plugin-hub">
      <div className="plugin-hub-header">
        <div>
          <div className="plugin-hub-eyebrow">
            <Plug size={14} />
            {t("plugins.eyebrow")}
          </div>
          <h1>{t("plugins.title")}</h1>
          <p>{t("plugins.subtitle")}</p>
        </div>
        <div className="plugin-hub-summary">
          <div className="plugin-stat-chip">
            <ShieldCheck size={14} />
            <span>
              <strong>{allowedCount}</strong> {t("plugins.statProjects")}
            </span>
          </div>
          <div className="plugin-stat-chip">
            <RefreshCw size={14} />
            <span>
              <strong>{pendingCount}</strong> {t("plugins.statPending")}
            </span>
          </div>
          <div className="plugin-stat-chip">
            <Globe size={14} />
            <span>
              {mcpHttpConfig.enabled ? t("plugins.httpOn") : t("plugins.httpOff")}
            </span>
          </div>
        </div>
      </div>

      <div className="plugin-tabs" role="tablist" aria-label={t("plugins.title")}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "connectors"}
          className={`plugin-tab ${tab === "connectors" ? "active" : ""}`}
          onClick={() => setTab("connectors")}
        >
          {t("plugins.tab.connectors")}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "permissions"}
          className={`plugin-tab ${tab === "permissions" ? "active" : ""}`}
          onClick={() => setTab("permissions")}
        >
          {t("plugins.tab.permissions")}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "handoffs"}
          className={`plugin-tab ${tab === "handoffs" ? "active" : ""}`}
          onClick={() => setTab("handoffs")}
        >
          {t("plugins.tab.handoffs")}
          {pendingCount > 0 && <span className="plugin-tab-count">{pendingCount}</span>}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "activity"}
          className={`plugin-tab ${tab === "activity" ? "active" : ""}`}
          onClick={() => setTab("activity")}
        >
          {t("plugins.tab.activity")}
        </button>
      </div>

      {tab === "connectors" && (
        <div className="plugin-panel">
          <div className="plugin-connector-grid">
            <article className="plugin-connector-card">
              <div className="plugin-connector-head">
                <span className="plugin-connector-icon"><Monitor size={18} /></span>
                <div>
                  <h3>Claude Desktop</h3>
                  <small>{t("plugins.mode.stdio")}</small>
                </div>
                <span className={`settings-mcp-badge ${allowedCount > 0 ? "approved" : "pending"}`}>
                  {allowedCount > 0 ? t("plugins.ready") : t("plugins.setupNeeded")}
                </span>
              </div>
              <p>{t("plugins.claude.desc")}</p>
              <div className="plugin-connector-actions">
                <button
                  type="button"
                  className="settings-mcp-mini-btn primary"
                  onClick={() => void copyText("claude", stdioSnippet)}
                >
                  {copiedKey === "claude" ? <Check size={13} /> : <Copy size={13} />}
                  {copiedKey === "claude" ? t("settings.mcp.copiedConfig") : t("settings.mcp.copyConfig")}
                </button>
                <button
                  type="button"
                  className="settings-mcp-mini-btn"
                  onClick={() => setTab("permissions")}
                >
                  {t("plugins.managePermissions")}
                </button>
              </div>
            </article>

            <article className="plugin-connector-card">
              <div className="plugin-connector-head">
                <span className="plugin-connector-icon"><Terminal size={18} /></span>
                <div>
                  <h3>Cursor</h3>
                  <small>{t("plugins.mode.stdio")}</small>
                </div>
                <span className={`settings-mcp-badge ${allowedCount > 0 ? "approved" : "pending"}`}>
                  {allowedCount > 0 ? t("plugins.ready") : t("plugins.setupNeeded")}
                </span>
              </div>
              <p>{t("plugins.cursor.desc")}</p>
              <div className="plugin-connector-actions">
                <button
                  type="button"
                  className="settings-mcp-mini-btn primary"
                  onClick={() => void copyText("cursor", stdioSnippet)}
                >
                  {copiedKey === "cursor" ? <Check size={13} /> : <Copy size={13} />}
                  {copiedKey === "cursor" ? t("settings.mcp.copiedConfig") : t("settings.mcp.copyConfig")}
                </button>
              </div>
            </article>

            <article className="plugin-connector-card">
              <div className="plugin-connector-head">
                <span className="plugin-connector-icon"><Terminal size={18} /></span>
                <div>
                  <h3>VS Code</h3>
                  <small>{t("plugins.mode.stdio")}</small>
                </div>
                <span className={`settings-mcp-badge ${allowedCount > 0 ? "approved" : "pending"}`}>
                  {allowedCount > 0 ? t("plugins.ready") : t("plugins.setupNeeded")}
                </span>
              </div>
              <p>{t("plugins.vscode.desc")}</p>
              <div className="plugin-connector-actions">
                <button
                  type="button"
                  className="settings-mcp-mini-btn primary"
                  onClick={() => void copyText("vscode", vsCodeSnippet)}
                >
                  {copiedKey === "vscode" ? <Check size={13} /> : <Copy size={13} />}
                  {copiedKey === "vscode" ? t("settings.mcp.copiedConfig") : t("settings.mcp.copyConfig")}
                </button>
              </div>
            </article>

            <article className="plugin-connector-card">
              <div className="plugin-connector-head">
                <span className="plugin-connector-icon"><Globe size={18} /></span>
                <div>
                  <h3>{t("plugins.httpCard.title")}</h3>
                  <small>{t("plugins.mode.http")}</small>
                </div>
                <span className={`settings-mcp-badge ${mcpHttpConfig.enabled ? "approved" : "pending"}`}>
                  {mcpHttpConfig.enabled ? t("plugins.httpOn") : t("plugins.httpOff")}
                </span>
              </div>
              <p>{t("plugins.httpCard.desc")}</p>
              <div className="plugin-connector-actions">
                <button
                  type="button"
                  className="settings-mcp-mini-btn primary"
                  onClick={() => void copyText("http-start", httpStartCmd)}
                >
                  {copiedKey === "http-start" ? <Check size={13} /> : <Copy size={13} />}
                  {copiedKey === "http-start" ? t("plugins.copiedCmd") : t("plugins.copyStartCmd")}
                </button>
                <button
                  type="button"
                  className="settings-mcp-mini-btn"
                  onClick={() => setTab("activity")}
                >
                  {t("plugins.configureHttp")}
                </button>
              </div>
            </article>
          </div>

          <div className="plugin-quick-handoff">
            <div>
              <h3>{t("plugins.quickPromptTitle")}</h3>
              <p>{t("plugins.quickPromptDesc")}</p>
            </div>
            <div className="plugin-quick-row">
              <select
                value={quickProjectId || projects[0]?.id || ""}
                onChange={(event) => setQuickProjectId(event.target.value)}
                disabled={projects.length === 0}
                aria-label={t("plugins.quickPromptTitle")}
              >
                {projects.length === 0 ? (
                  <option value="">{t("settings.mcp.noProjects")}</option>
                ) : (
                  projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))
                )}
              </select>
              <button
                type="button"
                className="settings-backup-button primary"
                disabled={projects.length === 0}
                onClick={() => void handleCopyProjectPrompt()}
              >
                {copiedKey === "quick-prompt" ? <Check size={15} /> : <Copy size={15} />}
                {copiedKey === "quick-prompt"
                  ? t("plugins.quickPromptCopied")
                  : t("plugins.quickPromptBtn")}
              </button>
            </div>
            {quickCopyStatus && (
              <p className="memory-success" role="status">{quickCopyStatus}</p>
            )}
          </div>

          <p className="plugin-footnote">{t("settings.mcp.note")}</p>
        </div>
      )}

      {tab === "permissions" && (
        <div className="plugin-panel plugin-card-surface">
          <h3>{t("settings.mcp.title")}</h3>
          <p>{t("settings.mcp.description")}</p>

          <div className="settings-mcp-toggles">
            <label className="settings-mcp-check">
              <input
                type="checkbox"
                checked={mcpAllowlist.allowSharedMemory}
                onChange={(event) =>
                  setMcpAllowlist((current) => ({
                    ...current,
                    allowSharedMemory: event.target.checked,
                  }))
                }
              />
              {t("settings.mcp.allowMemory")}
            </label>
            <label className="settings-mcp-check">
              <input
                type="checkbox"
                checked={mcpAllowlist.allowKnowledgeLibrary}
                onChange={(event) =>
                  setMcpAllowlist((current) => ({
                    ...current,
                    allowKnowledgeLibrary: event.target.checked,
                  }))
                }
              />
              {t("settings.mcp.allowKnowledge")}
            </label>
            <label className="settings-mcp-check">
              <input
                type="checkbox"
                checked={mcpAllowlist.allowHandoffWrite}
                onChange={(event) =>
                  setMcpAllowlist((current) => ({
                    ...current,
                    allowHandoffWrite: event.target.checked,
                  }))
                }
              />
              {t("settings.mcp.allowHandoffWrite")}
            </label>
            <small className="settings-mcp-hint">{t("settings.mcp.handoffWriteHint")}</small>
          </div>

          <div className="settings-mcp-projects">
            <strong>{t("settings.mcp.allowedProjects")}</strong>
            <div className="settings-mcp-project-list">
              {projects.length === 0 ? (
                <small>{t("settings.mcp.noProjects")}</small>
              ) : (
                projects.map((project) => (
                  <label className="settings-mcp-check" key={project.id}>
                    <input
                      type="checkbox"
                      checked={mcpAllowlist.allowedProjectIds.includes(project.id)}
                      onChange={() => onToggleProject(project.id)}
                    />
                    {project.name}
                  </label>
                ))
              )}
            </div>
          </div>

          <div className="settings-backup-actions">
            <button
              type="button"
              className="settings-backup-button primary"
              disabled={mcpSaving}
              onClick={() => void onSavePermissions()}
            >
              <Save size={15} />
              {mcpSaving ? t("settings.mcp.saving") : t("settings.mcp.save")}
            </button>
          </div>

          {mcpMessage && <p className="memory-success" role="status">{mcpMessage}</p>}
          {mcpError && <div className="playground-error" role="alert">{mcpError}</div>}

          {mcpPaths && (
            <div className="settings-mcp-meta">
              <strong>{t("settings.mcp.allowlistPath")}</strong>{" "}
              <span>{mcpPaths.allowlistPath}</span>
            </div>
          )}
        </div>
      )}

      {tab === "handoffs" && (
        <div className="plugin-panel plugin-card-surface">
          <div className="settings-mcp-subsection-header">
            <h3>{t("settings.mcp.handoffsTitle")}</h3>
            <button
              type="button"
              className="settings-mcp-mini-btn"
              onClick={() => void onRefreshActivity()}
            >
              <RefreshCw size={13} />
              {t("settings.mcp.refresh")}
            </button>
          </div>
          <p>{t("settings.mcp.handoffsDescription")}</p>
          {mcpHandoffMessage && (
            <p className="memory-success" role="status">{mcpHandoffMessage}</p>
          )}
          {mcpHandoffError && (
            <div className="playground-error" role="alert">{mcpHandoffError}</div>
          )}
          {mcpHandoffs.length === 0 ? (
            <small className="settings-mcp-hint">{t("settings.mcp.handoffsEmpty")}</small>
          ) : (
            <div className="settings-mcp-handoff-list">
              {mcpHandoffs.map((handoff) => {
                const projectLabel =
                  projects.find((p) => p.id === handoff.project_id)?.name ||
                  handoff.project_id;
                const badgeLabel =
                  handoff.status === "approved"
                    ? t("settings.mcp.statusApproved")
                    : handoff.status === "rejected"
                      ? t("settings.mcp.statusRejected")
                      : t("settings.mcp.statusPending");
                return (
                  <div className="settings-mcp-handoff-card" key={handoff.id}>
                    <div className="settings-mcp-handoff-top">
                      <strong>{handoff.title}</strong>
                      <span className={`settings-mcp-badge ${handoff.status}`}>
                        {badgeLabel}
                      </span>
                    </div>
                    <div className="settings-mcp-handoff-meta">
                      {projectLabel} • {handoff.source_ai || t("settings.mcp.externalAi")} →{" "}
                      {handoff.destination_ai || t("settings.mcp.anyAi")} • {handoff.created_at}
                    </div>
                    {handoff.objective && (
                      <p className="settings-mcp-handoff-body">
                        <strong>{t("settings.mcp.fieldObjective")}</strong> {handoff.objective}
                      </p>
                    )}
                    {handoff.instructions && (
                      <p className="settings-mcp-handoff-body">
                        <strong>{t("settings.mcp.fieldInstructions")}</strong> {handoff.instructions}
                      </p>
                    )}
                    {handoff.next_action && (
                      <p className="settings-mcp-handoff-body">
                        <strong>{t("settings.mcp.fieldNextAction")}</strong> {handoff.next_action}
                      </p>
                    )}
                    <div className="settings-mcp-small-actions">
                      <button
                        type="button"
                        className="settings-mcp-mini-btn"
                        onClick={() =>
                          void copyText(
                            `handoff-${handoff.id}`,
                            formatHandoffPrompt(handoff, projectLabel)
                          )
                        }
                      >
                        {copiedKey === `handoff-${handoff.id}` ? (
                          <Check size={13} />
                        ) : (
                          <Copy size={13} />
                        )}
                        {copiedKey === `handoff-${handoff.id}`
                          ? t("plugins.quickPromptCopied")
                          : t("plugins.copyHandoffPrompt")}
                      </button>
                      {handoff.status === "pending" && (
                        <>
                          <label className="settings-mcp-check">
                            <input
                              type="checkbox"
                              checked={mcpApplyContextIds[handoff.id] ?? true}
                              onChange={(event) =>
                                setMcpApplyContextIds((current) => ({
                                  ...current,
                                  [handoff.id]: event.target.checked,
                                }))
                              }
                            />
                            {t("settings.mcp.applyToContext")}
                          </label>
                          <button
                            type="button"
                            className="settings-mcp-mini-btn primary"
                            onClick={() => void onApproveHandoff(handoff.id)}
                          >
                            <Check size={13} />
                            {t("settings.mcp.approveHandoff")}
                          </button>
                          <button
                            type="button"
                            className="settings-mcp-mini-btn danger"
                            onClick={() => void onRejectHandoff(handoff.id)}
                          >
                            <X size={13} />
                            {t("settings.mcp.rejectHandoff")}
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="settings-mcp-mini-btn"
                        onClick={() => void onDeleteHandoff(handoff.id)}
                      >
                        <Trash2 size={13} />
                        {t("settings.mcp.deleteHandoff")}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === "activity" && (
        <div className="plugin-panel">
          <div className="plugin-card-surface">
            <div className="settings-mcp-subsection-header">
              <h3>{t("settings.mcp.auditTitle")}</h3>
              <div className="settings-mcp-small-actions">
                <button
                  type="button"
                  className="settings-mcp-mini-btn"
                  onClick={() => void onRefreshActivity()}
                >
                  <RefreshCw size={13} />
                  {t("settings.mcp.refresh")}
                </button>
                <button
                  type="button"
                  className="settings-mcp-mini-btn danger"
                  onClick={() => void onClearAuditLogs()}
                >
                  <Trash2 size={13} />
                  {t("settings.mcp.clearAudit")}
                </button>
              </div>
            </div>
            <p>{t("settings.mcp.auditDescription")}</p>
            {mcpAuditMessage && (
              <p className="memory-success" role="status">{mcpAuditMessage}</p>
            )}
            {mcpPaths?.auditLogPath && (
              <div className="settings-mcp-meta">
                <strong>{t("settings.mcp.auditPath")}</strong>{" "}
                <span>{mcpPaths.auditLogPath}</span>
              </div>
            )}
            {mcpAuditLogs.length === 0 ? (
              <small className="settings-mcp-hint">{t("settings.mcp.auditEmpty")}</small>
            ) : (
              <div className="settings-mcp-audit-list">
                {mcpAuditLogs.map((entry, idx) => (
                  <div className="settings-mcp-audit-row" key={`${entry.timestamp}-${idx}`}>
                    <span className="settings-mcp-audit-time">{entry.timestamp}</span>
                    <span className={`settings-mcp-badge ${entry.outcome}`}>
                      {entry.outcome}
                    </span>
                    <strong>{entry.tool}</strong>
                    <span>[{entry.transport}] {entry.client}</span>
                    <span className="settings-mcp-audit-summary">{entry.summary}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="plugin-card-surface">
            <h3>{t("settings.mcp.httpTitle")}</h3>
            <p>{t("settings.mcp.httpDescription")}</p>
            <div className="settings-mcp-http-grid">
              <label className="settings-mcp-check">
                <input
                  type="checkbox"
                  checked={mcpHttpConfig.enabled}
                  onChange={(event) =>
                    setMcpHttpConfig((current) => ({
                      ...current,
                      enabled: event.target.checked,
                    }))
                  }
                />
                {t("settings.mcp.httpEnable")}
              </label>
              <label className="settings-mcp-field">
                <span>{t("settings.mcp.httpPort")}</span>
                <input
                  type="number"
                  min={1024}
                  max={65535}
                  value={mcpHttpConfig.port}
                  onChange={(event) =>
                    setMcpHttpConfig((current) => ({
                      ...current,
                      port: Number(event.target.value),
                    }))
                  }
                />
              </label>
              <label className="settings-mcp-field">
                <span>{t("settings.mcp.httpToken")}</span>
                <div className="settings-mcp-token-row">
                  <input
                    type={mcpHttpShowToken ? "text" : "password"}
                    value={mcpHttpConfig.bearerToken}
                    onChange={(event) =>
                      setMcpHttpConfig((current) => ({
                        ...current,
                        bearerToken: event.target.value,
                      }))
                    }
                    placeholder={t("settings.mcp.httpTokenPlaceholder")}
                  />
                  <button
                    type="button"
                    className="settings-mcp-mini-btn"
                    onClick={() => setMcpHttpShowToken((prev) => !prev)}
                    aria-label={t("settings.mcp.httpToggleToken")}
                  >
                    {mcpHttpShowToken ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                  <button
                    type="button"
                    className="settings-mcp-mini-btn"
                    onClick={onGenerateHttpToken}
                  >
                    <KeyRound size={13} />
                    {t("settings.mcp.httpGenerateToken")}
                  </button>
                  <button
                    type="button"
                    className="settings-mcp-mini-btn"
                    onClick={() => void onCopyHttpToken()}
                  >
                    {mcpHttpTokenCopied ? <Check size={13} /> : <Copy size={13} />}
                    {mcpHttpTokenCopied
                      ? t("settings.mcp.httpCopiedToken")
                      : t("settings.mcp.httpCopyToken")}
                  </button>
                </div>
              </label>
              <label className="settings-mcp-field">
                <span>{t("settings.mcp.httpOrigins")}</span>
                <input
                  type="text"
                  value={mcpHttpOriginsText}
                  onChange={(event) => setMcpHttpOriginsText(event.target.value)}
                  placeholder="https://chatgpt.com, https://claude.ai"
                />
              </label>
            </div>
            <div className="settings-backup-actions">
              <button
                type="button"
                className="settings-backup-button primary"
                disabled={mcpHttpSaving}
                onClick={() => void onSaveHttpConfig()}
              >
                <Save size={15} />
                {mcpHttpSaving ? t("settings.mcp.saving") : t("settings.mcp.httpSave")}
              </button>
            </div>
            {mcpHttpMessage && (
              <p className="memory-success" role="status">{mcpHttpMessage}</p>
            )}
            {mcpHttpError && (
              <div className="playground-error" role="alert">{mcpHttpError}</div>
            )}
            <div className="settings-mcp-tunnel-box">
              <div className="settings-mcp-tunnel-header">
                <div>
                  <h4>{t("settings.mcp.tunnelTitle")}</h4>
                  <p>{t("settings.mcp.tunnelDescription")}</p>
                </div>
                <span
                  className={`settings-mcp-tunnel-badge status-${tunnelStatus?.status ?? "stopped"}`}
                >
                  {tunnelStatus?.status === "running"
                    ? t("settings.mcp.tunnelStatusRunning")
                    : tunnelStatus?.status === "starting"
                      ? t("settings.mcp.tunnelStatusStarting")
                      : tunnelStatus?.status === "error"
                        ? t("settings.mcp.tunnelStatusError")
                        : t("settings.mcp.tunnelStatusStopped")}
                </span>
              </div>

              {!hasChatGptOrigin && (
                <div className="settings-mcp-tunnel-warn">
                  <span>{t("settings.mcp.tunnelAddOriginHint")}</span>
                  <button
                    type="button"
                    className="settings-mcp-mini-btn"
                    onClick={handleAddChatGptOrigin}
                  >
                    {t("settings.mcp.tunnelAddOriginBtn")}
                  </button>
                </div>
              )}

              {tunnelStatus && !tunnelStatus.cloudflaredFound && (
                <div className="settings-mcp-tunnel-warn">
                  <span>
                    {t("settings.mcp.tunnelMissingCloudflared")}{" "}
                    <code>{tunnelStatus.toolsDir}</code>
                  </span>
                  <button
                    type="button"
                    className="settings-mcp-mini-btn"
                    onClick={() =>
                      void openUrl("https://github.com/cloudflare/cloudflared/releases/latest")
                    }
                  >
                    <ExternalLink size={13} />
                    {t("settings.mcp.tunnelDownloadCloudflared")}
                  </button>
                </div>
              )}

              {tunnelStatus && !tunnelStatus.nodeFound && (
                <div className="playground-error" role="alert">
                  {t("settings.mcp.tunnelMissingNode")}
                </div>
              )}

              {tunnelStatus && !tunnelStatus.mcpServerFound && (
                <div className="playground-error" role="alert">
                  {t("settings.mcp.tunnelMissingServer")}
                </div>
              )}

              <div className="settings-backup-actions">
                {tunnelStatus?.status === "running" || tunnelStatus?.status === "starting" ? (
                  <button
                    type="button"
                    className="settings-backup-button"
                    disabled={tunnelBusy}
                    onClick={() => void handleStopTunnel()}
                  >
                    <Square size={14} />
                    {t("settings.mcp.tunnelStop")}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="settings-backup-button primary"
                    disabled={
                      tunnelBusy ||
                      !mcpHttpConfig.enabled ||
                      mcpHttpConfig.bearerToken.trim().length < 32
                    }
                    onClick={() => void handleStartTunnel()}
                  >
                    <Play size={14} />
                    {t("settings.mcp.tunnelStart")}
                  </button>
                )}
              </div>

              {(!mcpHttpConfig.enabled || mcpHttpConfig.bearerToken.trim().length < 32) && (
                <p className="settings-mcp-tunnel-note">{t("settings.mcp.tunnelEnableFirst")}</p>
              )}

              {tunnelStatus?.mcpUrl && (
                <div className="settings-mcp-field">
                  <span>{t("settings.mcp.tunnelUrlLabel")}</span>
                  <div className="settings-mcp-token-row">
                    <input type="text" readOnly value={tunnelStatus.mcpUrl} />
                    <button
                      type="button"
                      className="settings-mcp-mini-btn"
                      onClick={() => void handleCopyTunnelUrl()}
                    >
                      {tunnelUrlCopied ? <Check size={13} /> : <Copy size={13} />}
                      {tunnelUrlCopied
                        ? t("settings.mcp.tunnelCopiedUrl")
                        : t("settings.mcp.tunnelCopyUrl")}
                    </button>
                  </div>
                  <p className="settings-mcp-tunnel-note">{t("settings.mcp.tunnelNote")}</p>
                </div>
              )}

              {(tunnelActionError || tunnelStatus?.error) && (
                <div className="playground-error" role="alert">
                  {tunnelActionError || tunnelStatus?.error}
                </div>
              )}
            </div>

            {mcpPaths?.httpConfigPath && (
              <div className="settings-mcp-meta">
                <strong>{t("settings.mcp.httpConfigPath")}</strong>{" "}
                <span>{mcpPaths.httpConfigPath}</span>
              </div>
            )}
            <pre className="settings-mcp-config">{`Endpoint: http://127.0.0.1:${mcpHttpConfig.port}/mcp\nStart:    npm --prefix <REPO_PATH>\\packages\\nexus-mcp run start:http`}</pre>
            <p>{t("settings.mcp.httpCommandNote")}</p>
          </div>
        </div>
      )}
    </section>
  );
}
