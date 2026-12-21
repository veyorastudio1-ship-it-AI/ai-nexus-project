
import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  Brain,
  Library,
  FolderKanban,
  PlugZap,
  ArrowLeftRight,
  Settings2,
  Sparkles,
  Clock3,
  Plus,
  Pencil,
  Trash2,
  X,
  Save,
  Search,
  FileText,
  BookOpen,
  Power,
  ExternalLink,
  Activity,
  Download,
  Upload,
  Copy,
  Check,
  RefreshCw,
  Eye,
  EyeOff,
  KeyRound,
} from "lucide-react";

import { save, open } from "@tauri-apps/plugin-dialog";
import { readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { isEncryptedBackupContent, parseBackup, serializeBackup } from "./lib/backup";
import {
  clearMcpAuditLogs,
  createDefaultMcpAllowlist,
  createDefaultMcpHttpConfig,
  generateBearerToken,
  getMcpAllowlist,
  getMcpAuditLogs,
  getMcpConfigPaths,
  getMcpHttpConfig,
  saveMcpAllowlist,
  saveMcpHttpConfig,
  type McpAllowlist,
  type McpAuditEntry,
  type McpConfigPaths,
  type McpHttpConfig,
} from "./lib/mcp";
import {
  initDatabase,
  getAppSetting,
  setAppSetting,
  getMemories,
  addMemory,
  updateMemory,
  deleteMemory,
  getKnowledgeItems,
  addKnowledgeItem,
  updateKnowledgeItem,
  deleteKnowledgeItem,
  getAIConnections,
  addAIConnection,
  updateAIConnection,
  setAIConnectionActive,
  deleteAIConnection,
  getProjects,
  addProject,
  updateProject,
  deleteProject,
  getProjectContext,
  saveProjectContext,
  getMcpHandoffs,
  approveMcpHandoff,
  rejectMcpHandoff,
  deleteMcpHandoff,
  exportDatabaseData,
  importDatabaseData,
  type McpHandoff,
  type ProjectContext,
  type Project,
  type MemoryItem,
  type KnowledgeItem,
  type AIConnection,
} from "./lib/database";

import { getVersion } from "@tauri-apps/api/app";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  checkForAppUpdate,
  downloadAndInstallAppUpdate,
  type AvailableUpdate,
} from "./lib/updater";
import { routeAIRequest } from "./lib/aiRouter";
import { testAIConnection } from "./lib/ai";
import { PROVIDER_PRESETS, getProviderPreset, validateProviderBaseUrl } from "./lib/providers";
import AITransferWorkspace from "./components/AITransferWorkspace";
import ProjectImportPanel from "./components/ProjectImportPanel";
import { translate, type Language, type TranslationKey } from "./i18n";

import {
  saveApiKey,
  deleteApiKey,
  hasApiKey,
} from "./lib/secureStorage";

type NavItem =
  | "overview" | "playground" | "projects"
  | "memory"
  | "knowledge"
  | "connections"
  | "transfers"
  | "settings";

type DatabaseStatus = "connecting" | "ready" | "error";

const navItems = [
  { id: "overview", labelKey: "nav.overview", icon: LayoutDashboard },
  { id: "playground", labelKey: "nav.playground", icon: Sparkles },
  { id: "projects", labelKey: "nav.projects", icon: FolderKanban },
  { id: "memory", labelKey: "nav.memory", icon: Brain },
  { id: "knowledge", labelKey: "nav.knowledge", icon: Library },
  { id: "connections", labelKey: "nav.connections", icon: PlugZap },
  { id: "transfers", labelKey: "nav.transfers", icon: ArrowLeftRight },
  { id: "settings", labelKey: "nav.settings", icon: Settings2 },
] as const;

export default function App() {
  const [active, setActive] = useState<NavItem>("overview");
  const [language, setLanguage] = useState<Language>("en");
  const [languageError, setLanguageError] = useState("");
  const [maxImportFileSize, setMaxImportFileSize] = useState("50");
  const [settingsError, setSettingsError] = useState("");
  const [settingsSuccess, setSettingsSuccess] = useState("");

  async function changeMaxImportFileSize(value: string) {
    setMaxImportFileSize(value);
    setSettingsError("");
    setSettingsSuccess("");

    const parsedValue = Number(value);

    if (!Number.isInteger(parsedValue) || parsedValue < 1 || parsedValue > 1024) {
      setSettingsError(t("settings.import.maxFileSize.invalid"));
      return;
    }

    try {
      await setAppSetting("max_import_file_size_mb", String(parsedValue));
      setSettingsSuccess(t("settings.import.maxFileSize.saved"));
    } catch (error) {
      console.error("Failed to save maximum file size:", error);
      setSettingsError(t("settings.import.maxFileSize.error"));
    }
  }
  const t = (key: TranslationKey) => translate(language, key);
  async function changeLanguage(next: Language) {
    setLanguage(next);
    setLanguageError("");
    try {
      await setAppSetting("language", next);
    } catch (error) {
      console.error("Failed to save language preference:", error);
      setLanguageError(t("settings.language.error"));
    }
  }

  const [backupPassphrase, setBackupPassphrase] = useState("");
  const [backupRestoreMode, setBackupRestoreMode] = useState<"merge" | "replace">("merge");
  const [backupBusy, setBackupBusy] = useState<"export" | "restore" | null>(null);
  const [backupMessage, setBackupMessage] = useState("");
  const [backupError, setBackupError] = useState("");
  const [mcpAllowlist, setMcpAllowlist] = useState<McpAllowlist>(createDefaultMcpAllowlist);
  const [mcpPaths, setMcpPaths] = useState<McpConfigPaths | null>(null);
  const [mcpSaving, setMcpSaving] = useState(false);
  const [mcpMessage, setMcpMessage] = useState("");
  const [mcpError, setMcpError] = useState("");
  const [mcpCopied, setMcpCopied] = useState(false);
  const [mcpHandoffs, setMcpHandoffs] = useState<McpHandoff[]>([]);
  const [mcpAuditLogs, setMcpAuditLogs] = useState<McpAuditEntry[]>([]);
  const [mcpApplyContextIds, setMcpApplyContextIds] = useState<Record<string, boolean>>({});
  const [mcpHandoffMessage, setMcpHandoffMessage] = useState("");
  const [mcpHandoffError, setMcpHandoffError] = useState("");
  const [mcpHttpConfig, setMcpHttpConfig] = useState<McpHttpConfig>(createDefaultMcpHttpConfig);
  const [mcpHttpOriginsText, setMcpHttpOriginsText] = useState("");
  const [mcpHttpShowToken, setMcpHttpShowToken] = useState(false);
  const [mcpHttpTokenCopied, setMcpHttpTokenCopied] = useState(false);
  const [mcpHttpSaving, setMcpHttpSaving] = useState(false);
  const [mcpHttpMessage, setMcpHttpMessage] = useState("");
  const [mcpHttpError, setMcpHttpError] = useState("");
  const [mcpAuditMessage, setMcpAuditMessage] = useState("");
  const [appVersion, setAppVersion] = useState("");
  const [availableUpdate, setAvailableUpdate] = useState<AvailableUpdate | null>(null);
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateInstalling, setUpdateInstalling] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<number | null>(null);
  const [updateStatusMessage, setUpdateStatusMessage] = useState("");
  const [updateError, setUpdateError] = useState("");

  async function handleCheckForUpdates() {
    setUpdateChecking(true);
    setUpdateStatusMessage("");
    setUpdateError("");
    try {
      const found = await checkForAppUpdate();
      setAvailableUpdate(found);
      if (!found) {
        setUpdateStatusMessage(t("settings.updater.upToDate"));
      }
    } catch (error) {
      console.error("Failed to check for updates:", error);
      setUpdateError(t("settings.updater.error"));
    } finally {
      setUpdateChecking(false);
    }
  }

  async function handleInstallUpdate() {
    if (!availableUpdate) return;
    setUpdateInstalling(true);
    setUpdateError("");
    setUpdateProgress(0);
    try {
      await downloadAndInstallAppUpdate(availableUpdate, (pct) => setUpdateProgress(pct));
    } catch (error) {
      console.error("Failed to install update:", error);
      setUpdateError(t("settings.updater.error"));
      setUpdateInstalling(false);
      setUpdateProgress(null);
    }
  }

  async function refreshMcpActivity() {
    try {
      const [handoffs, logs] = await Promise.all([
        getMcpHandoffs(),
        getMcpAuditLogs(80).catch(() => []),
      ]);
      setMcpHandoffs(handoffs);
      setMcpAuditLogs(logs);
    } catch (error) {
      console.error("Failed to refresh MCP activity:", error);
    }
  }

  async function handleApproveMcpHandoff(handoffId: string) {
    setMcpHandoffMessage("");
    setMcpHandoffError("");
    try {
      const applyCtx = mcpApplyContextIds[handoffId] ?? true;
      await approveMcpHandoff(handoffId, applyCtx);
      const updatedProjects = await getProjects();
      setProjects(updatedProjects);
      await refreshMcpActivity();
      setMcpHandoffMessage(t("settings.mcp.handoffApproved"));
    } catch (error) {
      console.error("Failed to approve MCP handoff:", error);
      setMcpHandoffError(t("settings.mcp.handoffError"));
    }
  }

  async function handleRejectMcpHandoff(handoffId: string) {
    setMcpHandoffMessage("");
    setMcpHandoffError("");
    try {
      await rejectMcpHandoff(handoffId);
      await refreshMcpActivity();
      setMcpHandoffMessage(t("settings.mcp.handoffRejected"));
    } catch (error) {
      console.error("Failed to reject MCP handoff:", error);
      setMcpHandoffError(t("settings.mcp.handoffError"));
    }
  }

  async function handleDeleteMcpHandoff(handoffId: string) {
    setMcpHandoffMessage("");
    setMcpHandoffError("");
    try {
      await deleteMcpHandoff(handoffId);
      await refreshMcpActivity();
    } catch (error) {
      console.error("Failed to delete MCP handoff:", error);
      setMcpHandoffError(t("settings.mcp.handoffError"));
    }
  }

  async function handleClearMcpAuditLogs() {
    setMcpAuditMessage("");
    try {
      await clearMcpAuditLogs();
      setMcpAuditLogs([]);
      setMcpAuditMessage(t("settings.mcp.auditCleared"));
    } catch (error) {
      console.error("Failed to clear MCP audit logs:", error);
    }
  }

  function handleGenerateHttpToken() {
    const token = generateBearerToken();
    setMcpHttpConfig((current) => ({ ...current, bearerToken: token }));
    setMcpHttpShowToken(true);
    setMcpHttpMessage("");
    setMcpHttpError("");
  }

  async function handleCopyHttpToken() {
    if (!mcpHttpConfig.bearerToken) return;
    try {
      await navigator.clipboard.writeText(mcpHttpConfig.bearerToken);
      setMcpHttpTokenCopied(true);
      setTimeout(() => setMcpHttpTokenCopied(false), 2000);
    } catch {
      // Ignore clipboard restrictions
    }
  }

  async function handleSaveMcpHttpConfig() {
    setMcpHttpSaving(true);
    setMcpHttpMessage("");
    setMcpHttpError("");
    try {
      const parsedPort = Number(mcpHttpConfig.port);
      const origins = mcpHttpOriginsText
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
      const saved = await saveMcpHttpConfig({
        ...mcpHttpConfig,
        port: Number.isInteger(parsedPort) ? parsedPort : 39120,
        allowedOrigins: origins,
      });
      setMcpHttpConfig(saved);
      setMcpHttpOriginsText(saved.allowedOrigins.join(", "));
      setMcpHttpMessage(t("settings.mcp.httpSaved"));
    } catch (error) {
      console.error("Failed to save MCP HTTP config:", error);
      setMcpHttpError(t("settings.mcp.httpSaveError"));
    } finally {
      setMcpHttpSaving(false);
    }
  }

  async function handleSaveMcpPermissions() {
    setMcpSaving(true);
    setMcpMessage("");
    setMcpError("");
    try {
      const saved = await saveMcpAllowlist(mcpAllowlist);
      setMcpAllowlist(saved);
      setMcpMessage(t("settings.mcp.saved"));
    } catch (error) {
      console.error("Failed to save MCP allowlist:", error);
      setMcpError(t("settings.mcp.saveError"));
    } finally {
      setMcpSaving(false);
    }
  }

  function toggleMcpProject(projectId: string) {
    setMcpAllowlist((current) => {
      const exists = current.allowedProjectIds.includes(projectId);
      return {
        ...current,
        allowedProjectIds: exists
          ? current.allowedProjectIds.filter((id) => id !== projectId)
          : [...current.allowedProjectIds, projectId],
      };
    });
  }

  const mcpClientConfigSnippet = JSON.stringify(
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

  async function handleCopyMcpConfig() {
    try {
      await navigator.clipboard.writeText(mcpClientConfigSnippet);
      setMcpCopied(true);
      setTimeout(() => setMcpCopied(false), 2000);
    } catch {
      // Ignore clipboard restrictions
    }
  }

  async function handleExportBackup() {
    setBackupError("");
    setBackupMessage("");
    setBackupBusy("export");
    try {
      const dateStamp = new Date().toISOString().slice(0, 10);
      const targetPath = await save({
        defaultPath: `ai-nexus-backup-${dateStamp}.json`,
        filters: [{ name: "AI Nexus Backup (JSON)", extensions: ["json"] }],
      });
      if (!targetPath) return;

      const data = await exportDatabaseData();
      const serialized = await serializeBackup(data, backupPassphrase);
      await writeTextFile(targetPath, serialized);
      setBackupMessage(t("settings.backup.exportSuccess"));
    } catch (error) {
      console.error("Backup export failed:", error);
      setBackupError(
        error instanceof Error ? error.message : t("settings.backup.error")
      );
    } finally {
      setBackupBusy(null);
    }
  }

  async function handleRestoreBackup() {
    setBackupError("");
    setBackupMessage("");

    if (
      backupRestoreMode === "replace" &&
      !window.confirm(t("settings.backup.replaceConfirm"))
    ) {
      return;
    }

    setBackupBusy("restore");
    try {
      const selected = await open({
        multiple: false,
        directory: false,
        filters: [{ name: "AI Nexus Backup (JSON)", extensions: ["json"] }],
      });
      if (!selected || Array.isArray(selected)) return;

      const raw = await readTextFile(selected);
      if (isEncryptedBackupContent(raw) && !backupPassphrase.trim()) {
        throw new Error(
          language === "id"
            ? "Backup ini terenkripsi. Masukkan passphrase terlebih dahulu."
            : "This backup is encrypted. Please enter the passphrase first."
        );
      }

      const parsed = await parseBackup(raw, backupPassphrase);
      await importDatabaseData(parsed.data, backupRestoreMode);

      const [memoryData, knowledgeData, connectionData, projectData, savedLang] =
        await Promise.all([
          getMemories(),
          getKnowledgeItems(),
          getAIConnections(),
          getProjects(),
          getAppSetting("language"),
        ]);

      setMemories(memoryData);
      setKnowledgeItems(knowledgeData);
      setAIConnections(connectionData);
      setProjects(projectData);
      if (savedLang === "id" || savedLang === "en") {
        setLanguage(savedLang);
      }
      setBackupMessage(t("settings.backup.restoreSuccess"));
    } catch (error) {
      console.error("Backup restore failed:", error);
      setBackupError(
        error instanceof Error ? error.message : t("settings.backup.error")
      );
    } finally {
      setBackupBusy(null);
    }
  }
  const [databaseStatus, setDatabaseStatus] =
    useState<DatabaseStatus>("connecting");

  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [knowledgeItems, setKnowledgeItems] = useState<KnowledgeItem[]>([]);
  const [aiConnections, setAIConnections] = useState<AIConnection[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [projectObjective, setProjectObjective] = useState("");
  const [projectBackground, setProjectBackground] = useState("");
  const [projectInstructions, setProjectInstructions] = useState("");
  const [projectContextSaving, setProjectContextSaving] = useState(false);
  const [projectContextMessage, setProjectContextMessage] = useState("");
  const [projectContextError, setProjectContextError] = useState("");
  const [importPanelOpen, setImportPanelOpen] = useState(false);
  const [projectFormOpen, setProjectFormOpen] = useState(false);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [projectName, setProjectName] = useState("");
  const [projectDescription, setProjectDescription] = useState("");
  const [projectError, setProjectError] = useState("");

  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [source, setSource] = useState("");
  const [memoryError, setMemoryError] = useState("");

  const [connectionFormOpen, setConnectionFormOpen] = useState(false);
  const [editingConnectionId, setEditingConnectionId] =
    useState<string | null>(null);
  const [connectionProvider, setConnectionProvider] =
    useState("OpenAI Compatible");
  const [connectionName, setConnectionName] = useState("");
  const [connectionBaseUrl, setConnectionBaseUrl] = useState("");
  const [connectionModel, setConnectionModel] = useState("");
  const [connectionError, setConnectionError] = useState("");

  const [connectionApiKey, setConnectionApiKey] = useState("");
  const [connectionHasApiKey, setConnectionHasApiKey] = useState(false);
  const [savingConnection, setSavingConnection] = useState(false);
  const [testingConnectionId, setTestingConnectionId] = useState<string | null>(null);
  const [connectionStatusMessage, setConnectionStatusMessage] = useState("");

  const [playgroundConnectionId, setPlaygroundConnectionId] = useState("");
  const [playgroundSystemPrompt, setPlaygroundSystemPrompt] = useState("");
  const [playgroundPrompt, setPlaygroundPrompt] = useState("");
  const [playgroundMessages, setPlaygroundMessages] = useState<
    { role: "user" | "assistant"; content: string; model?: string }[]
  >([]);
  const [playgroundLoading, setPlaygroundLoading] = useState(false);
  const [playgroundError, setPlaygroundError] = useState("");
  const [playgroundProjectId, setPlaygroundProjectId] = useState('');
  const [useSharedMemory, setUseSharedMemory] = useState(false);
  const [useKnowledgeLibrary, setUseKnowledgeLibrary] = useState(false);

  async function loadMemories() {
    setMemories(await getMemories());
  }

  async function loadKnowledgeItems() {
    setKnowledgeItems(await getKnowledgeItems());
  }

  async function loadAIConnections() {
    setAIConnections(await getAIConnections());
  }
  async function loadProjects() {
    setProjects(await getProjects());
  }

  useEffect(() => {
    let mounted = true;

    async function initialize() {
      try {
        await initDatabase();
        const savedLanguage = await getAppSetting("language");
        const savedMaxFileSize = await getAppSetting("max_import_file_size_mb");
        const parsedMaxFileSize = Number(savedMaxFileSize);
        const initialMaxFileSize =
          Number.isInteger(parsedMaxFileSize) &&
          parsedMaxFileSize >= 1 &&
          parsedMaxFileSize <= 1024
            ? String(parsedMaxFileSize)
            : "50";
        const initialLanguage: Language = savedLanguage === "id" ? "id" : "en";

        const [
          memoryData,
          knowledgeData,
          connectionData,
          projectData,
          allowlistData,
          pathsData,
          handoffData,
          auditData,
          httpCfgData,
        ] = await Promise.all([
          getMemories(),
          getKnowledgeItems(),
          getAIConnections(),
          getProjects(),
          getMcpAllowlist().catch(() => createDefaultMcpAllowlist()),
          getMcpConfigPaths().catch(() => null),
          getMcpHandoffs().catch(() => []),
          getMcpAuditLogs(80).catch(() => []),
          getMcpHttpConfig().catch(() => createDefaultMcpHttpConfig()),
        ]);

        if (mounted) {
          setLanguage(initialLanguage);
          setMaxImportFileSize(initialMaxFileSize);
          setMemories(memoryData);
          setKnowledgeItems(knowledgeData);
          setAIConnections(connectionData);
          setProjects(projectData);
          setMcpAllowlist(allowlistData);
          setMcpPaths(pathsData);
          setMcpHandoffs(handoffData);
          setMcpAuditLogs(auditData);
          setMcpHttpConfig(httpCfgData);
          setMcpHttpOriginsText(httpCfgData.allowedOrigins.join(", "));
          setDatabaseStatus("ready");
        }
      } catch (error) {
        console.error("Database initialization failed:", error);

        if (mounted) {
          setDatabaseStatus("error");
        }
      }
    }

    initialize();
    getVersion()
      .then((ver) => {
        if (mounted) setAppVersion(ver);
      })
      .catch(() => {});

    const timer = window.setTimeout(() => {
      checkForAppUpdate()
        .then((found) => {
          if (mounted && found) setAvailableUpdate(found);
        })
        .catch(() => {
          // Silent background check so offline users are never interrupted.
        });
    }, 5000);

    return () => {
      mounted = false;
      window.clearTimeout(timer);
    };
  }, []);

  function closeProjectForm() {
    setProjectFormOpen(false);
    setEditingProjectId(null);
    setProjectName("");
    setProjectDescription("");
    setProjectError("");
  }

  function openNewProjectForm() {
    setEditingProjectId(null);
    setProjectName("");
    setProjectDescription("");
    setProjectError("");
    setProjectFormOpen(true);
  }

  async function loadProjectContext(projectId: string) {
    try {
      const context = await getProjectContext(projectId);

      setProjectObjective(context?.objective ?? "");
      setProjectBackground(context?.background ?? "");
      setProjectInstructions(context?.instructions ?? "");
    } catch (error) {
      console.error("Failed to load project context:", error);
      setProjectObjective("");
      setProjectBackground("");
      setProjectInstructions("");
    }
  }
  function openProject(project: Project) {
    setSelectedProject(project);
    setProjectObjective("");
    setProjectBackground("");
    setProjectInstructions("");
    setProjectContextMessage("");
    setProjectContextError("");
    void loadProjectContext(project.id);
  }

  async function handleSaveProjectContext() {
    if (!selectedProject) return;

    setProjectContextSaving(true);
    setProjectContextMessage("");
    setProjectContextError("");

    try {
      await saveProjectContext(
        selectedProject.id,
        projectObjective,
        projectBackground,
        projectInstructions
      );
      setProjectContextMessage(t("projects.context.saved"));
    } catch (error) {
      console.error("Failed to save project context:", error);
      setProjectContextError(t("projects.context.saveError"));
    } finally {
      setProjectContextSaving(false);
    }
  }
  function closeProjectDetail() {
    setSelectedProject(null);
  }

  function openEditProject(project: Project) {
    setEditingProjectId(project.id);
    setProjectName(project.name);
    setProjectDescription(project.description);
    setProjectError("");
    setProjectFormOpen(true);
  }

  async function handleSaveProject() {
    if (!projectName.trim()) {
      setProjectError(t("projects.validation.nameRequired"));
      return;
    }

    try {
      if (editingProjectId) {
        const currentProject = projects.find(
          (project) => project.id === editingProjectId
        );

        await updateProject(
          editingProjectId,
          projectName,
          projectDescription,
          currentProject?.status ?? "active"
        );
      } else {
        await addProject(projectName, projectDescription);
      }

      await loadProjects();
      closeProjectForm();
    } catch (error) {
      console.error("Failed to save project:", error);
      setProjectError(t("projects.error.save"));
    }
  }

  async function handleDeleteProject(id: string) {
    const confirmed = window.confirm(t("projects.confirmDelete"));

    if (!confirmed) return;

    try {
      await deleteProject(id);
      await loadProjects();
    } catch (error) {
      console.error("Failed to delete project:", error);
      setProjectError(t("projects.error.delete"));
    }
  }

  function closeForm() {
    setShowForm(false);
    setEditingId(null);
    setTitle("");
    setContent("");
    setSource("");
    setMemoryError("");
  }

  function openNewForm() {
    setEditingId(null);
    setTitle("");
    setContent("");
    setSource("");
    setMemoryError("");
    setShowForm(true);
  }

  function openEditMemory(memory: MemoryItem) {
    setEditingId(memory.id);
    setTitle(memory.title);
    setContent(memory.content);
    setSource("");
    setMemoryError("");
    setShowForm(true);
  }

  function openEditKnowledge(item: KnowledgeItem) {
    setEditingId(item.id);
    setTitle(item.title);
    setContent(item.content);
    setSource(item.source || "");
    setMemoryError("");
    setShowForm(true);
  }

  
  async function handleSaveMemory() {
    if (!title.trim() || !content.trim()) {
      setMemoryError(t("library.validation.memoryRequired"));
      return;
    }

    try {
      if (editingId) {
        await updateMemory(editingId, title.trim(), content.trim());
      } else {
        await addMemory(title.trim(), content.trim());
      }

      await loadMemories();
      closeForm();
    } catch (error) {
      console.error("Failed to save memory:", error);
      setMemoryError(t("library.error.saveMemory"));
    }
  }
async function handleSaveKnowledge() {
    if (!title.trim() || !content.trim()) {
      setMemoryError(t("library.validation.knowledgeRequired"));
      return;
    }

    try {
      if (editingId) {
        await updateKnowledgeItem(
          editingId,
          title.trim(),
          content.trim(),
          source.trim() || null
        );
      } else {
        await addKnowledgeItem(
          title.trim(),
          content.trim(),
          source.trim() || null
        );
      }

      await loadKnowledgeItems();
      closeForm();
    } catch (error) {
      console.error("Failed to save knowledge item:", error);
      setMemoryError(t("library.error.saveKnowledge"));
    }
  }

  async function handleDeleteMemory(id: string) {
    if (!window.confirm(t("library.confirmDeleteMemory"))) {
      return;
    }

    try {
      await deleteMemory(id);
      await loadMemories();
    } catch (error) {
      console.error("Failed to delete memory:", error);
      setMemoryError(t("library.error.deleteMemory"));
    }
  }

  async function handleDeleteKnowledge(id: string) {
    if (!window.confirm(t("library.confirmDeleteKnowledge"))) {
      return;
    }

    try {
      await deleteKnowledgeItem(id);
      await loadKnowledgeItems();
    } catch (error) {
      console.error("Failed to delete knowledge item:", error);
      setMemoryError(t("library.error.deleteKnowledge"));
    }
  }

  function handleProviderChange(nextProvider: string) {
    const nextPreset = getProviderPreset(nextProvider);
    const trimmedCurrentUrl = connectionBaseUrl.trim();
    const isPresetDefault = PROVIDER_PRESETS.some(
      (preset) => preset.defaultBaseUrl && preset.defaultBaseUrl === trimmedCurrentUrl
    );
    setConnectionProvider(nextProvider);
    if (!trimmedCurrentUrl || isPresetDefault) {
      setConnectionBaseUrl(nextPreset.defaultBaseUrl);
    }
    setConnectionError("");
    setConnectionStatusMessage("");
  }

  function closeConnectionForm() {
    setConnectionFormOpen(false);
    setEditingConnectionId(null);
    setConnectionProvider("OpenAI Compatible");
    setConnectionName("");
    setConnectionBaseUrl("");
    setConnectionModel("");
    setConnectionApiKey("");
    setConnectionHasApiKey(false);
    setSavingConnection(false);
    setConnectionError("");
    setConnectionStatusMessage("");
  }

  function openNewConnectionForm() {
    setEditingConnectionId(null);
    setConnectionProvider("OpenAI Compatible");
    setConnectionName("");
    setConnectionBaseUrl("");
    setConnectionModel("");
    setConnectionApiKey("");
    setConnectionHasApiKey(false);
    setSavingConnection(false);
    setConnectionError("");
    setConnectionFormOpen(true);
  }

  async function openEditConnection(connection: AIConnection) {
    setEditingConnectionId(connection.id);
    setConnectionProvider(connection.provider);
    setConnectionName(connection.display_name);
    setConnectionBaseUrl(connection.base_url || "");
    setConnectionModel(connection.model || "");
    setConnectionApiKey("");
    setConnectionHasApiKey(false);
    setSavingConnection(false);
    setConnectionError("");

    try {
      setConnectionHasApiKey(await hasApiKey(connection.id));
    } catch (error) {
      console.error("Failed to check API key:", error);
    }

    setConnectionFormOpen(true);
  }

    async function handleSaveConnection() {
    if (!connectionName.trim()) {
      setConnectionError(t("connections.validation.nameRequired"));
      return;
    }

    const preset = getProviderPreset(connectionProvider);
    const resolvedBaseUrl = connectionBaseUrl.trim() || preset.defaultBaseUrl;
    if (resolvedBaseUrl) {
      const urlError = validateProviderBaseUrl(resolvedBaseUrl);
      if (urlError) {
        setConnectionError(urlError);
        return;
      }
    }

    setSavingConnection(true);
    setConnectionError("");
    setConnectionStatusMessage("");

    try {
      let connectionId = editingConnectionId;

      if (editingConnectionId) {
        await updateAIConnection(
          editingConnectionId,
          connectionProvider,
          connectionName.trim(),
          resolvedBaseUrl || null,
          connectionModel.trim() || null
        );
      } else {
        connectionId = await addAIConnection(
          connectionProvider,
          connectionName.trim(),
          resolvedBaseUrl || null,
          connectionModel.trim() || null
        );
      }

      if (connectionId && connectionApiKey.trim()) {
        await saveApiKey(connectionId, connectionApiKey.trim());
      }

      await loadAIConnections();
      closeConnectionForm();
    } catch (error) {
      console.error("Failed to save AI connection:", error);
      setConnectionError(t("connections.error.save"));
    } finally {
      setSavingConnection(false);
    }
  }

  async function handleDeleteSavedApiKey() {
    if (!editingConnectionId) return;
    if (!window.confirm(t("connections.apiKey.deleteConfirm"))) return;

    setConnectionError("");
    setConnectionStatusMessage("");
    try {
      await deleteApiKey(editingConnectionId);
      setConnectionHasApiKey(false);
      setConnectionApiKey("");
      setConnectionStatusMessage(t("connections.apiKey.deleted"));
    } catch (error) {
      console.error("Failed to remove API key:", error);
      setConnectionError(t("connections.error.deleteApiKey"));
    }
  }

  async function handleOpenProviderApiKeyPage(provider: string) {
    const preset = getProviderPreset(provider);
    if (!preset.apiKeyUrl || !preset.apiKeyUrl.startsWith("https://")) {
      return;
    }

    setConnectionError("");
    try {
      await openUrl(preset.apiKeyUrl);
    } catch (error) {
      console.error("Failed to open provider API key page:", error);
      setConnectionError(t("connections.apiKey.openError"));
    }
  }

  async function handleTestConnection(connection: AIConnection) {
    const preset = getProviderPreset(connection.provider);
    const resolvedBaseUrl = connection.base_url?.trim() || preset.defaultBaseUrl;
    if (!resolvedBaseUrl) {
      setConnectionError(t("connections.test.missingBaseUrl"));
      return;
    }
    if (!connection.model?.trim()) {
      setConnectionError(t("connections.test.missingModel"));
      return;
    }

    setTestingConnectionId(connection.id);
    setConnectionError("");
    setConnectionStatusMessage("");
    try {
      const result = await testAIConnection({
        connectionId: connection.id,
        provider: connection.provider,
        baseUrl: resolvedBaseUrl,
        model: connection.model,
      });
      setConnectionStatusMessage(
        `${t("connections.test.success")}: ${connection.display_name} (${result.model})`
      );
    } catch (error) {
      console.error("Connection test failed:", error);
      setConnectionError(
        error instanceof Error ? error.message : "Connection test failed."
      );
    } finally {
      setTestingConnectionId(null);
    }
  }
async function handleToggleConnection(connection: AIConnection) {
    try {
      await setAIConnectionActive(
        connection.id,
        connection.is_active !== 1
      );
      await loadAIConnections();
    } catch (error) {
      console.error("Failed to update connection status:", error);
      setConnectionError(t("connections.error.toggle"));
    }
  }

  async function handleDeleteConnection(id: string) {
    if (!window.confirm(t("connections.confirmDelete"))) {
      return;
    }

    try {
      await deleteAIConnection(id);
      try {
        await deleteApiKey(id);
      } catch (keyError) {
        console.warn("Failed to delete API key from credential store:", keyError);
      }
      await loadAIConnections();
    } catch (error) {
      console.error("Failed to delete AI connection:", error);
      setConnectionError(t("connections.error.delete"));
    }
  }

  async function handlePlaygroundSend() {
    const prompt = playgroundPrompt.trim();

    if (!prompt || playgroundLoading) return;

    if (!playgroundConnectionId) {
      setPlaygroundError(t("playground.error.selectConnection"));
      return;
    }

    const selectedConnection = aiConnections.find(
      (connection) => connection.id === playgroundConnectionId
    );

    if (!selectedConnection) {
      setPlaygroundError(t("playground.error.connectionNotFound"));
      return;
    }

    if (selectedConnection.is_active !== 1) {
      setPlaygroundError(t("playground.error.connectionInactive"));
      return;
    }

    const userMessage = { role: "user" as const, content: prompt };
    const conversationHistory = [...playgroundMessages, userMessage];

    setPlaygroundMessages(conversationHistory);
    setPlaygroundPrompt("");
    setPlaygroundLoading(true);
    setPlaygroundError("");

    try {
      const selectedProject = projects.find(
        (project) => project.id === playgroundProjectId
      );
      const selectedProjectContext = playgroundProjectId
        ? await getProjectContext(playgroundProjectId)
        : null;
      const projectContextPrompt = selectedProject
        ? [
            "PROJECT CONTEXT",
            `Project Name: ${selectedProject.name}`,
            `Project Description: ${selectedProject.description || "None"}`,
            `Project Status: ${selectedProject.status || "None"}`,
            `Objective: ${selectedProjectContext?.objective || "None"}`,
            `Background: ${selectedProjectContext?.background || "None"}`,
            `Instructions: ${selectedProjectContext?.instructions || "None"}`,
          ].join("\n")
        : "";
      const sharedMemoryPrompt = useSharedMemory && memories.length > 0
        ? [
            "SHARED MEMORY",
            ...memories.map((memory) => `- ${memory.title}: ${memory.content}`),
          ].join("\n")
        : "";
      const knowledgeLibraryPrompt = useKnowledgeLibrary && knowledgeItems.length > 0
        ? [
            "KNOWLEDGE LIBRARY",
            ...knowledgeItems.map((item) => `- ${item.title}${item.source ? ` (Source: ${item.source})` : ""}: ${item.content}`),
          ].join("\n")
        : "";
      const combinedSystemPrompt = [
        projectContextPrompt,
        sharedMemoryPrompt,
        knowledgeLibraryPrompt,
        playgroundSystemPrompt.trim(),
      ].filter(Boolean).join("\n\n");
      const response = await routeAIRequest(
        {
          connectionId: playgroundConnectionId,
          messages: conversationHistory.map(({ role, content }) => ({
            role,
            content,
          })),
          systemPrompt: combinedSystemPrompt || undefined,
        },
        aiConnections
      );

      setPlaygroundMessages((previous) => [
        ...previous,
        {
          role: "assistant" as const,
          content: response.content,
          model: response.model,
        },
      ]);
    } catch (error) {
      console.error("AI Playground request failed:", error);
      setPlaygroundError(
        error instanceof Error
          ? error.message
          : t("playground.error.sendFailed")
      );
    } finally {
      setPlaygroundLoading(false);
    }
  }
  const filteredMemories = memories.filter((item) =>
    `${item.title} ${item.content}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  const filteredKnowledge = knowledgeItems.filter((item) =>
    `${item.title} ${item.content} ${item.source || ""}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  const filteredConnections = aiConnections.filter((item) =>
    `${item.display_name} ${item.provider} ${item.model || ""}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  const isProjects = active === "projects";
  const isMemory = active === "memory";
  const isKnowledge = active === "knowledge";
  const isConnections = active === "connections";
  const isPlayground = active === "playground";
  const isLibraryModule = isMemory || isKnowledge;

  const currentItems = isMemory ? filteredMemories : filteredKnowledge;
  const totalItems = isMemory ? memories.length : knowledgeItems.length;

  const statusText = {
    connecting: t("overview.database.statusConnecting"),
    ready: t("overview.database.statusReady"),
    error: t("overview.database.statusError"),
  };

  return (
    <main className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">N</div>
          <div>
            <strong>AI NEXUS</strong>
            <span>{t("sidebar.tagline")}</span>
          </div>
        </div>

        <div className="workspace-label">{t("sidebar.workspace")}</div>

        <nav aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;

            return (
              <button
                key={item.id}
                className={`nav-item ${active === item.id ? "active" : ""}`}
                onClick={() => {
                  setActive(item.id);
                  setSearch("");
                  closeForm();
                  closeConnectionForm();
                }}
              >
                <span className="nav-icon">
                  <Icon size={18} strokeWidth={1.8} />
                </span>
                {t(item.labelKey)}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <span className="local-indicator">
            <i /> {t("sidebar.localMode")}
          </span>
          <small>AI Nexus {"\u00B7"} v0.1.0</small>
        </div>
      </aside>

      <section className="main-panel">
        <header className="topbar">
          <div className="breadcrumb">
            AI Nexus <span>/</span>{" "}
            {navItems.find((item) => item.id === active)?.labelKey ? t(navItems.find((item) => item.id === active)!.labelKey) : ""}
          </div>

          <div className="profile">
            <span className="avatar">N</span>
            <span>AI Nexus</span>
          </div>
        </header>

        <div className="content">
          {availableUpdate && active !== "settings" && (
            <div className="update-banner" role="status">
              <span>
                {t("settings.updater.available")} <strong>v{availableUpdate.version}</strong>
              </span>
              <button
                type="button"
                className="settings-mcp-mini-btn primary"
                disabled={updateInstalling}
                onClick={() => void handleInstallUpdate()}
              >
                <Download size={13} />
                {updateInstalling
                  ? updateProgress !== null
                    ? `${t("settings.updater.installing")} (${updateProgress}%)`
                    : t("settings.updater.installing")
                  : t("settings.updater.install")}
              </button>
            </div>
          )}
          {active !== "transfers" && (
            <>
          <div className="eyebrow">{t("overview.tagline")}</div>

          <h1>
            {active === "overview"
              ? t("overview.heading")
              : navItems.find((item) => item.id === active)?.labelKey ? t(navItems.find((item) => item.id === active)!.labelKey) : ""}
          </h1>

          <p className="intro">
            {t("overview.intro")}
          </p>
            </>
          )}
          {active === "overview" && (
            <>
              <div className="status-card">
                <div className="status-symbol">
                  <Sparkles size={24} strokeWidth={1.7} />
                </div>

                <div className="status-copy">
                  <strong>
                    {databaseStatus === "ready"
                      ? t("overview.database.ready")
                      : databaseStatus === "error"
                        ? t("overview.database.error")
                        : t("overview.database.initializing")}
                  </strong>
                  <span>{statusText[databaseStatus]}</span>
                </div>

                <span className="status-pill">
                  {databaseStatus === "ready"
                    ? t("overview.database.connected")
                    : databaseStatus === "error"
                      ? t("overview.database.failed")
                      : t("overview.database.connecting")}
                </span>
              </div>

              <div className="section-heading">
                <div>
                  <h2>{t("overview.modules.title")}</h2>
                  <p>{t("overview.modules.description")}</p>
                </div>
              </div>

              <div className="module-grid">
                <button
                  type="button"
                  className="module-card module-card-button"
                  onClick={() => setActive("memory")}
                >
                  <span className="module-icon">
                    <Brain size={23} />
                  </span>
                  <h3>{t("overview.memory.title")}</h3>
                  <p>
                    {t('overview.memory.description')}
                  </p>
                  <strong>{memories.length} {t('overview.memory.saved')}</strong>
                  <span className="module-state">{t("overview.modules.open")} →</span>
                </button>

                <button
                  type="button"
                  className="module-card module-card-button"
                  onClick={() => setActive("knowledge")}
                >
                  <span className="module-icon">
                    <Library size={23} />
                  </span>
                  <h3>{t("overview.knowledge.title")}</h3>
                  <p>
                    {t('overview.knowledge.description')}
                  </p>
                  <strong>{knowledgeItems.length} {t('overview.knowledge.saved')}</strong>
                  <span className="module-state">{t("overview.modules.open")} →</span>
                </button>

                <button
                  type="button"
                  className="module-card module-card-button"
                  onClick={() => setActive("connections")}
                >
                  <span className="module-icon">
                    <PlugZap size={23} />
                  </span>
                  <h3>{t("overview.connections.title")}</h3>
                  <p>
                    {t('overview.connections.description')}
                  </p>
                  <strong>
                    {aiConnections.length} {t('overview.connections.count')} · {aiConnections.filter((item) => item.is_active === 1).length} {t('overview.connections.active')}
                  </strong>
                  <span className="module-state">{t("overview.modules.open")} →</span>
                </button>
                <button
                  type="button"
                  className="module-card module-card-button"
                  onClick={() => setActive("transfers")}
                >
                  <span className="module-icon">
                    <ArrowLeftRight size={23} />
                  </span>
                  <h3>{t("overview.transfers.title")}</h3>
                  <p>
                    {t("overview.transfers.description")}
                  </p>
                  <span className="module-state">{t("overview.modules.open")} →</span>
                </button>
              </div>

              <div className="note">
                <strong>{t("overview.openSource.title")}</strong>
                <span>{t("overview.openSource.description")}</span>
              </div>
            </>
          )}

          {isProjects && !selectedProject && (
            <>
              <div className="memory-toolbar">
                <div className="memory-count">
                  <strong>{projects.length} {t('projects.count')}</strong>
                  <span>{t('projects.description')}</span>
                </div>
                <button
                  className="memory-add-button"
                  onClick={openNewProjectForm}
                >
                  <Plus size={15} />
                  {t('projects.new')}
                </button>
              </div>

              {projectFormOpen && (
                <div className="memory-form">
                  <div className="memory-form-heading">
                    <h2>{editingProjectId ? t("projects.edit") : t("projects.create")}</h2>
                    <button
                      className="icon-button"
                      onClick={closeProjectForm}
                      title={t("projects.closeForm")}
                    >
                      <X size={16} />
                    </button>
                  </div>

                  <label htmlFor="project-name">{t('projects.name')}</label>
                  <input
                    id="project-name"
                    type="text"
                    placeholder={t("projects.name.placeholder")}
                    value={projectName}
                    onChange={(event) => setProjectName(event.target.value)}
                  />

                  <label htmlFor="project-description">{t('projects.description.label')}</label>
                  <textarea
                    id="project-description"
                    rows={4}
                    placeholder={t("projects.description.placeholder")}
                    value={projectDescription}
                    onChange={(event) => setProjectDescription(event.target.value)}
                  />

                  {projectError && (
                    <div className="memory-error">{projectError}</div>
                  )}

                  <div className="memory-form-actions">
                    <button
                      className="memory-cancel-button"
                      onClick={closeProjectForm}
                    >
                      {t("common.cancel")}
                    </button>
                    <button
                      className="memory-save-button"
                      onClick={handleSaveProject}
                    >
                      <Save size={15} />
                      {editingProjectId ? t("projects.saveChanges") : t("projects.createAction")}
                    </button>
                  </div>
                </div>
              )}

              {projects.length === 0 && !projectFormOpen && (
                <div className="empty-state">
                  <div className="empty-icon">
                    <FolderKanban size={28} />
                  </div>
                  <h2>{t('projects.empty.title')}</h2>
                  <p>
                    {t("projects.empty.description")}
                  </p>
                  <button
                    className="memory-add-button"
                    onClick={openNewProjectForm}
                  >
                    <Plus size={15} />
                    {t('projects.empty.createFirst')}
                  </button>
                </div>
              )}

            </>
          )}

              {isProjects && !selectedProject && projects.length > 0 && (
                <div className="project-grid">
                  {projects.map((project) => (
                    <div className="project-card" key={project.id} onClick={() => openProject(project)}>
                      <div className="project-card-top">
                        <span className="module-icon">
                          <FolderKanban size={21} />
                        </span>
                        <div className="project-actions">
                          <button
                            className="icon-button"
                            title={t("projects.editTitle")}
                            onClick={(event) => { event.stopPropagation(); openEditProject(project); }}
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            className="icon-button delete-button"
                            title={t("projects.deleteTitle")}
                            onClick={(event) => { event.stopPropagation(); handleDeleteProject(project.id); }}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>

                      <h3>{project.name}</h3>
                      <p className="project-description">
                        {project.description || t("projects.noDescription")}
                      </p>

                      <div className="project-card-footer">
                        <span className="project-status">
                          <span className="project-status-dot" />
                          {project.status}
                        </span>
                        <span className="project-date">
                          {new Date(project.created_at).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

          {isProjects && selectedProject && (
            <div className="project-detail">
              <button className="project-detail-back" onClick={closeProjectDetail}>
                {t('projects.back')}
              </button>

              <div className="project-detail-header">
                <div className="project-detail-identity">
                  <div className="project-detail-icon">
                    <FolderKanban size={26} />
                  </div>
                  <div>
                    <h1>{selectedProject.name}</h1>
                    <p>{selectedProject.description || t("projects.noDescription")}</p>
                  </div>
                </div>

                <span className="project-status">
                  <span className="project-status-dot" />
                  {selectedProject.status}
                </span>
              </div>

              <div className="project-detail-content">
                <div className="project-detail-section project-context-section">
                  <div className="project-context-heading">
                    <div>
                      <h2>{t("projects.context.title")}</h2>
                      <p>{t("projects.context.description")}</p>
                    </div>
                    <button
                      type="button"
                      className="project-import-toggle-button"
                      onClick={() => setImportPanelOpen(true)}
                    >
                      {t("projects.importContext")}
                    </button>
                  </div>

                  <div className="project-context-form">
                    <div className="project-context-field">
                      <label htmlFor="project-objective">{t("projects.objective")}</label>
                      <textarea
                        id="project-objective"
                        value={projectObjective}
                        onChange={(event) => setProjectObjective(event.target.value)}
                        placeholder={t("projects.objective.placeholder")}
                        rows={3}
                      />
                    </div>

                    <div className="project-context-field">
                      <label htmlFor="project-background">{t("projects.background")}</label>
                      <textarea
                        id="project-background"
                        value={projectBackground}
                        onChange={(event) => setProjectBackground(event.target.value)}
                        placeholder={t("projects.background.placeholder")}
                        rows={5}
                      />
                    </div>

                    <div className="project-context-field">
                      <label htmlFor="project-instructions">{t("projects.instructions")}</label>
                      <textarea
                        id="project-instructions"
                        value={projectInstructions}
                        onChange={(event) => setProjectInstructions(event.target.value)}
                        placeholder={t("projects.instructions.placeholder")}
                        rows={5}
                      />
                    </div>

                    {projectContextMessage && (
                      <p className="memory-success" role="status">{projectContextMessage}</p>
                    )}

                    {projectContextError && (
                      <p className="memory-error" role="alert">{projectContextError}</p>
                    )}

                    <div className="project-context-actions">
                      <button
                        className="project-context-save"
                        onClick={handleSaveProjectContext}
                        disabled={projectContextSaving}
                      >

                        <Save size={16} />
                        {projectContextSaving ? t("projects.saving") : t("projects.saveContext")}
                      </button>
                    </div>
                  </div>
                </div>

                {importPanelOpen && selectedProject && (
                  <ProjectImportPanel
                    language={language}
                    onClose={() => setImportPanelOpen(false)}
                    existingContext={{
                      objective: projectObjective,
                      background: projectBackground,
                      instructions: projectInstructions,
                    }}
                    onApplyContext={async (draft) => {
                      await saveProjectContext(
                        selectedProject.id,
                        draft.objective,
                        draft.background,
                        draft.instructions
                      );
                      setProjectObjective(draft.objective);
                      setProjectBackground(draft.background);
                      setProjectInstructions(draft.instructions);
                    }}
                  />
                )}

                <div className="project-detail-section">
                  <h2>{t("projects.workspace.title")}</h2>
                  <p>{t("projects.workspace.description")}</p>
                </div>
              </div>
            </div>
          )}
          {isLibraryModule && (
            <>
              <div className="memory-toolbar">
                <div className="memory-count">
                  <strong>{totalItems}</strong>
                  <span>
                    {isMemory ? t("overview.memory.saved") : t("overview.knowledge.saved")}
                  </span>
                </div>

                <button
                  className="memory-add-button"
                  onClick={openNewForm}
                >
                  <Plus size={16} />
                  {isMemory ? t("library.memory.add") : t("library.knowledge.add")}
                </button>
              </div>

              <div className="memory-search">
                <Search size={17} />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={
                    isMemory
                      ? t("library.memory.search")
                      : t("library.knowledge.search")
                  }
                />
              </div>

              {showForm && (
                <div className="memory-form">
                  <div className="memory-form-heading">
                    <h2>
                      {editingId
                        ? isMemory
                          ? t("library.memory.edit")
                          : t("library.knowledge.edit")
                        : isMemory
                          ? t("library.memory.create")
                          : t("library.knowledge.create")}
                    </h2>

                    <button
                      className="memory-icon-button"
                      onClick={closeForm}
                      aria-label={t("library.closeForm")}
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <label htmlFor="item-title">{t("library.title")}</label>
                  <input
                    id="item-title"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder={t("library.title.placeholder")}
                    maxLength={150}
                  />

                  {!isMemory && (
                    <>
                      <label htmlFor="item-source">
                        {t("library.source")}
                      </label>
                      <input
                        id="item-source"
                        value={source}
                        onChange={(event) => setSource(event.target.value)}
                        placeholder={t("library.source.placeholder")}
                        maxLength={300}
                      />
                    </>
                  )}

                  <label htmlFor="item-content">
                    {isMemory ? t("library.memory.content") : t("library.knowledge.content")}
                  </label>
                  <textarea
                    id="item-content"
                    value={content}
                    onChange={(event) => setContent(event.target.value)}
                    placeholder={
                      isMemory
                        ? t("library.memory.content.placeholder")
                        : t("library.knowledge.content.placeholder")
                    }
                    rows={6}
                  />

                  {memoryError && (
                    <p className="memory-error">{memoryError}</p>
                  )}

                  <div className="memory-form-actions">
                    <button
                      className="memory-cancel-button"
                      onClick={closeForm}
                    >
                      {t("common.cancel")}
                    </button>

                    <button
                      className="memory-save-button"
                      onClick={
                        isMemory
                          ? handleSaveMemory
                          : handleSaveKnowledge
                      }
                    >
                      <Save size={15} />
                      {editingId
                        ? t("library.saveChanges")
                        : isMemory
                          ? t("library.saveMemory")
                          : t("library.saveDocument")}
                    </button>
                  </div>
                </div>
              )}

              <div className="memory-list">
                {currentItems.length === 0 ? (
                  <div className="memory-empty">
                    {isMemory ? (
                      <Brain size={28} />
                    ) : (
                      <BookOpen size={28} />
                    )}

                    <h2>
                      {search
                        ? t("library.empty.search")
                        : isMemory
                          ? t("library.empty.memory")
                          : t("library.empty.knowledge")}
                    </h2>

                    <p>
                      {search
                        ? t("library.empty.search.description")
                        : isMemory
                          ? t("library.empty.memory.description")
                          : t("library.empty.knowledge.description")}
                    </p>

                    {!search && (
                      <button
                        className="memory-add-button"
                        onClick={openNewForm}
                      >
                        <Plus size={16} />
                        {isMemory
                          ? t("library.createFirstMemory")
                          : t("library.addFirstDocument")}
                      </button>
                    )}
                  </div>
                ) : (
                  currentItems.map((item) => (
                    <article className="memory-item" key={item.id}>
                      <div className="memory-item-content">
                        <h3>
                          {!isMemory && (
                            <FileText
                              size={15}
                              className="knowledge-title-icon"
                            />
                          )}
                          {item.title}
                        </h3>

                        <p>{item.content}</p>

                        {!isMemory &&
                          (item as KnowledgeItem).source && (
                            <span>
                              {t("library.item.sourceLabel")} {(item as KnowledgeItem).source}
                            </span>
                          )}

                        <span>{t("library.item.created")} {item.created_at}</span>
                      </div>

                      <div className="memory-item-actions">
                        <button
                          className="memory-icon-button"
                          onClick={() =>
                            isMemory
                              ? openEditMemory(item as MemoryItem)
                              : openEditKnowledge(item as KnowledgeItem)
                          }
                          aria-label={t("library.item.edit")}
                          title={t("library.item.edit")}
                        >
                          <Pencil size={16} />
                        </button>

                        <button
                          className="memory-icon-button delete"
                          onClick={() =>
                            isMemory
                              ? handleDeleteMemory(item.id)
                              : handleDeleteKnowledge(item.id)
                          }
                          aria-label={t("library.item.delete")}
                          title={t("library.item.delete")}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </article>
                  ))
                )}
              </div>
            </>
          )}

          {isConnections && (
            <>
              <div className="memory-toolbar">
                <div className="memory-count">
                  <strong>{aiConnections.length}</strong>
                  <span>{t("connections.saved")}</span>
                </div>

                <button
                  className="memory-add-button"
                  onClick={openNewConnectionForm}
                >
                  <Plus size={16} />
                  {t("connections.add")}
                </button>
              </div>

              <div className="memory-search">
                <Search size={17} />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={t("connections.search")}
                />
              </div>

              {connectionFormOpen && (
                <div className="memory-form">
                  <div className="memory-form-heading">
                    <h2>
                      {editingConnectionId
                        ? t("connections.edit")
                        : t("connections.create")}
                    </h2>

                    <button
                      className="memory-icon-button"
                      onClick={closeConnectionForm}
                      aria-label={t("library.closeForm")}
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <label htmlFor="connection-provider">
                    {t("connections.provider")}
                  </label>
                  <select
                    id="connection-provider"
                    value={connectionProvider}
                    onChange={(event) =>
                      handleProviderChange(event.target.value)
                    }
                  >
                    {PROVIDER_PRESETS.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.label}
                      </option>
                    ))}
                  </select>

                  <label htmlFor="connection-name">
                    {t("connections.name")}
                  </label>
                  <input
                    id="connection-name"
                    value={connectionName}
                    onChange={(event) =>
                      setConnectionName(event.target.value)
                    }
                    placeholder={t("connections.name.placeholder")}
                    maxLength={150}
                  />

                  <label htmlFor="connection-url">
                    {t("connections.url")}
                  </label>
                  <input
                    id="connection-url"
                    value={connectionBaseUrl}
                    onChange={(event) =>
                      setConnectionBaseUrl(event.target.value)
                    }
                    placeholder={getProviderPreset(connectionProvider).defaultBaseUrl || t("connections.url.placeholder")}
                  />

                  <label htmlFor="connection-model">
                    {t("connections.model")}
                  </label>
                  <input
                    id="connection-model"
                    value={connectionModel}
                    onChange={(event) =>
                      setConnectionModel(event.target.value)
                    }
                    placeholder={getProviderPreset(connectionProvider).modelPlaceholder || t("connections.model.placeholder")}
                  />

                  <div className="connection-api-key-header">
                    <label htmlFor="connection-api-key">
                      {getProviderPreset(connectionProvider).requiresApiKey
                        ? t("connections.apiKey")
                        : t("connections.apiKey.optional")}
                    </label>
                    {getProviderPreset(connectionProvider).apiKeyUrl && (
                      <button
                        type="button"
                        className="connection-helper-button"
                        onClick={() => void handleOpenProviderApiKeyPage(connectionProvider)}
                      >
                        <ExternalLink size={13} />
                        {t("connections.apiKey.get")}
                      </button>
                    )}
                  </div>
                  <input
                    id="connection-api-key"
                    type="password"
                    value={connectionApiKey}
                    onChange={(event) =>
                      setConnectionApiKey(event.target.value)
                    }
                    placeholder={
                      editingConnectionId && connectionHasApiKey
                        ? t("connections.apiKey.replace")
                        : t("connections.apiKey.enter")
                    }
                    autoComplete="new-password"
                  />

                  {editingConnectionId && connectionHasApiKey && (
                    <div className="connection-key-status-row">
                      <p className="memory-success">
                        {t("connections.apiKey.saved")}
                      </p>
                      <button
                        type="button"
                        className="connection-danger-inline"
                        onClick={() => void handleDeleteSavedApiKey()}
                      >
                        <Trash2 size={13} />
                        {t("connections.apiKey.delete")}
                      </button>
                    </div>
                  )}

                  {connectionStatusMessage && (
                    <p className="memory-success">{connectionStatusMessage}</p>
                  )}

                  {connectionError && (
                    <p className="memory-error">{connectionError}</p>
                  )}

                  <div className="memory-form-actions">
                    <button
                      className="memory-cancel-button"
                      onClick={closeConnectionForm}
                      disabled={savingConnection}
                    >
                      {t("common.cancel")}
                    </button>

                    <button
                      className="memory-save-button"
                      onClick={handleSaveConnection}
                      disabled={savingConnection}
                    >
                      <Save size={15} />
                      {editingConnectionId
                        ? t("library.saveChanges")
                        : t("connections.save")}
                    </button>
                  </div>
                </div>
              )}

              {connectionStatusMessage && !connectionFormOpen && (
                <p className="memory-success">{connectionStatusMessage}</p>
              )}

              {connectionError && !connectionFormOpen && (
                <p className="memory-error">{connectionError}</p>
              )}

              <div className="memory-list">
                {filteredConnections.length === 0 ? (
                  <div className="memory-empty">
                    <PlugZap size={28} />
                    <h2>
                      {search
                        ? t("connections.empty.search")
                        : t("connections.empty.title")}
                    </h2>
                    <p>
                      {search
                        ? t("library.empty.search.description")
                        : t("connections.empty.description")}
                    </p>

                    {!search && (
                      <button
                        className="memory-add-button"
                        onClick={openNewConnectionForm}
                      >
                        <Plus size={16} />
                        {t("connections.empty.addFirst")}
                      </button>
                    )}
                  </div>
                ) : (
                  filteredConnections.map((connection) => (
                    <article className="memory-item" key={connection.id}>
                      <div className="memory-item-content">
                        <h3>{connection.display_name}</h3>
                        <p>
                          {t("connections.provider.label")} {connection.provider}
                        </p>
                        {connection.model && (
                          <span>{t("connections.model.label")} {connection.model}</span>
                        )}
                        {connection.base_url && (
                          <span>{t("connections.url.label")} {connection.base_url}</span>
                        )}
                        <span
                          className={`connection-status-badge ${connection.is_active === 1 ? "is-active" : ""}`}
                        >
                          <span className="connection-status-dot" />
                          {connection.is_active === 1 ? t("connections.active") : t("connections.inactive")}
                        </span>
                      </div>

                      <div className="memory-item-actions">
                        <button
                          type="button"
                          className="connection-helper-button"
                          onClick={() => void handleTestConnection(connection)}
                          disabled={testingConnectionId === connection.id}
                          aria-label={t("connections.test")}
                          title={t("connections.test")}
                        >
                          <Activity size={14} />
                          {testingConnectionId === connection.id ? t("connections.testing") : t("connections.test")}
                        </button>

                        <button
                          type="button"
                          className={`connection-toggle-button ${connection.is_active === 1 ? "is-active" : ""}`}
                          onClick={() => handleToggleConnection(connection)}
                          aria-label={connection.is_active === 1 ? t("connections.disable.label") : t("connections.enable.labelActive")}
                          title={connection.is_active === 1 ? t("connections.disable.label") : t("connections.enable.labelActive")}
                        >
                          <Power size={15} />
                          {connection.is_active === 1 ? t("connections.disable") : t("connections.enable")}
                        </button>

                        <button
                          className="memory-icon-button"
                          onClick={() =>
                            openEditConnection(connection)
                          }
                          aria-label={t("connections.edit.label")}
                          title={t("library.item.edit")}
                        >
                          <Pencil size={16} />
                        </button>

                        <button
                          className="memory-icon-button delete"
                          onClick={() =>
                            handleDeleteConnection(connection.id)
                          }
                          aria-label={t("connections.delete.label")}
                          title={t("library.item.delete")}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </article>
                  ))
                )}
              </div>
            </>
          )}

          {isPlayground && (
            <section className="playground-panel">
              <header className="playground-header">
                <div><h2>{t("playground.title")}</h2><p>{t("playground.description")}</p></div>
                <button type="button" className="playground-clear-button" disabled={!playgroundMessages.length || playgroundLoading} onClick={() => { setPlaygroundMessages([]); setPlaygroundError(""); }}>{t("playground.clear")}</button>
              </header>
              <div className="playground-controls">
                <label htmlFor="playground-connection">{t("playground.connection")}</label>
                <select id="playground-connection" value={playgroundConnectionId} onChange={(event) => { setPlaygroundConnectionId(event.target.value); setPlaygroundError(""); }}>
                  <option value="">{t("playground.connection.select")}</option>
                  {aiConnections.filter((connection) => connection.is_active === 1).map((connection) => <option key={connection.id} value={connection.id}>{connection.display_name} · {connection.model || connection.provider}</option>)}
                </select>
                <div className="playground-project-selector">
                  <label htmlFor="playground-project">{t("playground.project")}</label>
                  <select id="playground-project" value={playgroundProjectId} onChange={(event) => setPlaygroundProjectId(event.target.value)}>
                    <option value="">{t("playground.project.none")}</option>
                    {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>) }
                  </select>
                </div>
                <div className="playground-context-toggles">
                  <label>
                    <input type="checkbox" checked={useSharedMemory} onChange={(event) => setUseSharedMemory(event.target.checked)} />
                    {t("playground.memory")}
                  </label>
                  <label>
                    <input type="checkbox" checked={useKnowledgeLibrary} onChange={(event) => setUseKnowledgeLibrary(event.target.checked)} />
                    {t("playground.knowledge")}
                  </label>
                </div>
                <details className="playground-system-prompt"><summary>{t("playground.systemPrompt")}</summary><textarea rows={3} value={playgroundSystemPrompt} onChange={(event) => setPlaygroundSystemPrompt(event.target.value)} placeholder={t("playground.systemPrompt.placeholder")} /></details>
              </div>
              <div className="playground-chat">
                {!playgroundMessages.length && !playgroundLoading ? <div className="playground-empty"><Sparkles size={26}/><h3>{t("playground.empty.title")}</h3><p>{t("playground.empty.description")}</p></div> : <div className="playground-message-list">
                  {playgroundMessages.map((message, index) => <article key={`${message.role}-${index}`} className={`playground-message ${message.role}`}><div className="playground-message-label">{message.role === "user" ? t("playground.you") : t("playground.ai")}{message.model && message.role === "assistant" && <span>{message.model}</span>}</div><div className="playground-message-content">{message.content}</div></article>)}
                  {playgroundLoading && <div className="playground-thinking"><span className="playground-thinking-dot"/>{t("playground.thinking")}</div>}
                </div>}
              </div>
              {playgroundError && <div className="playground-error" role="alert">{playgroundError}</div>}
              <form className="playground-composer" onSubmit={(event) => { event.preventDefault(); void handlePlaygroundSend(); }}>
                <textarea rows={3} value={playgroundPrompt} disabled={playgroundLoading} onChange={(event) => setPlaygroundPrompt(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void handlePlaygroundSend(); } }} placeholder={t("playground.message.placeholder")}/>
                <button className="playground-send-button" type="submit" disabled={playgroundLoading || !playgroundPrompt.trim()}>{playgroundLoading ? t("playground.sending") : t("playground.send")}</button>
              </form>
            </section>
          )}


          {active === "transfers" && (
            <AITransferWorkspace
              projects={projects}
              language={language}
              onBack={() => setActive("overview")}
            />
          )}
          {active === "settings" && (
            <section className="settings-panel">
              <div className="settings-section">
                <h2>{t("settings.title")}</h2>
                <p>{t("settings.description")}</p>

                <div className="settings-field">
                  <label htmlFor="app-language">{t("settings.language")}</label>
                  <p>{t("settings.language.description")}</p>
                  <select
                    id="app-language"
                    value={language}
                    onChange={(event) => void changeLanguage(event.target.value as Language)}
                  >
                    <option value="en">{t("settings.language.english")}</option>
                    <option value="id">{t("settings.language.indonesian")}</option>
                  </select>
                </div>

                <div className="settings-import-section">
                  <h3>{t("settings.import.title")}</h3>
                  <p>{t("settings.import.description")}</p>

                  <div className="settings-field">
                    <label htmlFor="max-import-file-size">
                      {t("settings.import.maxFileSize")}
                    </label>
                    <p>{t("settings.import.maxFileSize.description")}</p>
                    <input
                      id="max-import-file-size"
                      type="number"
                      min="1"
                      max="1024"
                      step="1"
                      value={maxImportFileSize}
                      onChange={(event) =>
                        void changeMaxImportFileSize(event.target.value)
                      }
                    />
                    <p>{t("settings.import.maxFileSize.unit")}</p>
                  </div>

                  {settingsError && (
                    <div className="playground-error" role="alert">
                      {settingsError}
                    </div>
                  )}

                  {settingsSuccess && (
                    <p role="status">{settingsSuccess}</p>
                  )}
                </div>
                <div className="settings-backup-section">
                  <h3>{t("settings.backup.title")}</h3>
                  <p>{t("settings.backup.description")}</p>

                  <div className="settings-field">
                    <label htmlFor="backup-passphrase">
                      {t("settings.backup.passphrase")}
                    </label>
                    <input
                      id="backup-passphrase"
                      type="password"
                      value={backupPassphrase}
                      onChange={(event) => setBackupPassphrase(event.target.value)}
                      placeholder={t("settings.backup.passphrase.placeholder")}
                      autoComplete="new-password"
                    />
                  </div>

                  <div className="settings-field">
                    <label htmlFor="backup-restore-mode">
                      {t("settings.backup.mode")}
                    </label>
                    <select
                      id="backup-restore-mode"
                      value={backupRestoreMode}
                      onChange={(event) =>
                        setBackupRestoreMode(event.target.value as "merge" | "replace")
                      }
                    >
                      <option value="merge">{t("settings.backup.mode.merge")}</option>
                      <option value="replace">{t("settings.backup.mode.replace")}</option>
                    </select>
                  </div>

                  <div className="settings-backup-actions">
                    <button
                      type="button"
                      className="settings-backup-button primary"
                      disabled={backupBusy !== null}
                      onClick={() => void handleExportBackup()}
                    >
                      <Download size={15} />
                      {backupBusy === "export"
                        ? t("settings.backup.exporting")
                        : t("settings.backup.export")}
                    </button>

                    <button
                      type="button"
                      className="settings-backup-button"
                      disabled={backupBusy !== null}
                      onClick={() => void handleRestoreBackup()}
                    >
                      <Upload size={15} />
                      {backupBusy === "restore"
                        ? t("settings.backup.restoring")
                        : t("settings.backup.restore")}
                    </button>
                  </div>

                  {backupMessage && (
                    <p className="memory-success" role="status">{backupMessage}</p>
                  )}

                  {backupError && (
                    <div className="playground-error" role="alert">
                      {backupError}
                    </div>
                  )}
                </div>

                <div className="settings-mcp-section">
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
                    <small className="settings-mcp-hint">
                      {t("settings.mcp.handoffWriteHint")}
                    </small>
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
                              onChange={() => toggleMcpProject(project.id)}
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
                      onClick={() => void handleSaveMcpPermissions()}
                    >
                      <Save size={15} />
                      {mcpSaving ? t("settings.mcp.saving") : t("settings.mcp.save")}
                    </button>
                    <button
                      type="button"
                      className="settings-backup-button"
                      onClick={() => void handleCopyMcpConfig()}
                    >
                      {mcpCopied ? <Check size={15} /> : <Copy size={15} />}
                      {mcpCopied ? t("settings.mcp.copiedConfig") : t("settings.mcp.copyConfig")}
                    </button>
                  </div>

                  {mcpMessage && (
                    <p className="memory-success" role="status">{mcpMessage}</p>
                  )}

                  {mcpError && (
                    <div className="playground-error" role="alert">{mcpError}</div>
                  )}

                  {mcpPaths && (
                    <div className="settings-mcp-meta">
                      <strong>{t("settings.mcp.allowlistPath")}</strong>{" "}
                      <span>{mcpPaths.allowlistPath}</span>
                    </div>
                  )}

                  <pre className="settings-mcp-config">{mcpClientConfigSnippet}</pre>
                  <p>{t("settings.mcp.note")}</p>

                  <div className="settings-mcp-subsection">
                    <div className="settings-mcp-subsection-header">
                      <h4>{t("settings.mcp.handoffsTitle")}</h4>
                      <button
                        type="button"
                        className="settings-mcp-mini-btn"
                        onClick={() => void refreshMcpActivity()}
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
                                      onClick={() => void handleApproveMcpHandoff(handoff.id)}
                                    >
                                      <Check size={13} />
                                      {t("settings.mcp.approveHandoff")}
                                    </button>
                                    <button
                                      type="button"
                                      className="settings-mcp-mini-btn danger"
                                      onClick={() => void handleRejectMcpHandoff(handoff.id)}
                                    >
                                      <X size={13} />
                                      {t("settings.mcp.rejectHandoff")}
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  className="settings-mcp-mini-btn"
                                  onClick={() => void handleDeleteMcpHandoff(handoff.id)}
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

                  <div className="settings-mcp-subsection">
                    <div className="settings-mcp-subsection-header">
                      <h4>{t("settings.mcp.auditTitle")}</h4>
                      <div className="settings-mcp-small-actions">
                        <button
                          type="button"
                          className="settings-mcp-mini-btn"
                          onClick={() => void refreshMcpActivity()}
                        >
                          <RefreshCw size={13} />
                          {t("settings.mcp.refresh")}
                        </button>
                        <button
                          type="button"
                          className="settings-mcp-mini-btn danger"
                          onClick={() => void handleClearMcpAuditLogs()}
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

                  <div className="settings-mcp-subsection">
                    <h4>{t("settings.mcp.httpTitle")}</h4>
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
                            onClick={handleGenerateHttpToken}
                          >
                            <KeyRound size={13} />
                            {t("settings.mcp.httpGenerateToken")}
                          </button>
                          <button
                            type="button"
                            className="settings-mcp-mini-btn"
                            onClick={() => void handleCopyHttpToken()}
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
                        onClick={() => void handleSaveMcpHttpConfig()}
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

                <div className="settings-updater-section">
                  <h3>{t("settings.updater.title")}</h3>
                  <p>{t("settings.updater.description")}</p>
                  {appVersion && (
                    <div className="settings-mcp-meta">
                      <strong>{t("settings.updater.currentVersion")}</strong>{" "}
                      <span>v{appVersion}</span>
                    </div>
                  )}
                  <div className="settings-backup-actions">
                    <button
                      type="button"
                      className="settings-backup-button"
                      disabled={updateChecking || updateInstalling}
                      onClick={() => void handleCheckForUpdates()}
                    >
                      <RefreshCw size={15} />
                      {updateChecking
                        ? t("settings.updater.checking")
                        : t("settings.updater.check")}
                    </button>
                  </div>
                  {updateStatusMessage && (
                    <p className="memory-success" role="status">{updateStatusMessage}</p>
                  )}
                  {updateError && (
                    <div className="playground-error" role="alert">{updateError}</div>
                  )}
                  {availableUpdate && (
                    <div className="settings-updater-card">
                      <strong>
                        {t("settings.updater.available")} v{availableUpdate.version}
                      </strong>
                      {availableUpdate.body && (
                        <p className="settings-updater-notes">{availableUpdate.body}</p>
                      )}
                      {updateInstalling && updateProgress !== null && (
                        <progress
                          className="settings-updater-progress"
                          max={100}
                          value={updateProgress}
                          aria-label="Download progress"
                        />
                      )}
                      <div className="settings-backup-actions">
                        <button
                          type="button"
                          className="settings-backup-button primary"
                          disabled={updateInstalling}
                          onClick={() => void handleInstallUpdate()}
                        >
                          <Download size={15} />
                          {updateInstalling
                            ? updateProgress !== null
                              ? `${t("settings.updater.installing")} (${updateProgress}%)`
                              : t("settings.updater.installing")
                            : t("settings.updater.install")}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {languageError && (
                  <div className="playground-error" role="alert">
                    {languageError}
                  </div>
                )}
              </div>
            </section>
          )}
        </div>

        <footer>
          AI NEXUS <span>{"\u00B7"}</span> {t("footer.openSource")}
          <span>{"\u00B7"}</span> {t("footer.tagline")}
        </footer>
      </section>
    </main>
  );
}
