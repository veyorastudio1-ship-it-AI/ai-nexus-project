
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
} from "lucide-react";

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
  type ProjectContext,
  type Project,
  type MemoryItem,
  type KnowledgeItem,
  type AIConnection,
} from "./lib/database";

import { routeAIRequest } from "./lib/aiRouter";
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
      setSettingsError("Maximum file size must be between 1 and 1024 MB.");
      return;
    }

    try {
      await setAppSetting("max_import_file_size_mb", String(parsedValue));
      setSettingsSuccess("Maximum file size saved successfully.");
    } catch (error) {
      console.error("Failed to save maximum file size:", error);
      setSettingsError("Failed to save maximum file size.");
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
      setLanguageError("Failed to save language preference.");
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

        const [memoryData, knowledgeData, connectionData, projectData] =
          await Promise.all([
            getMemories(),
            getKnowledgeItems(),
            getAIConnections(),
            getProjects(),
          ]);

        if (mounted) {
          setLanguage(initialLanguage);
          setMaxImportFileSize(initialMaxFileSize);
          setMemories(memoryData);
          setKnowledgeItems(knowledgeData);
          setAIConnections(connectionData);
          setProjects(projectData);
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

    return () => {
      mounted = false;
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
    void loadProjectContext(project.id);
  }

  async function handleSaveProjectContext() {
    if (!selectedProject) return;

    setProjectContextSaving(true);

    try {
      await saveProjectContext(
        selectedProject.id,
        projectObjective,
        projectBackground,
        projectInstructions
      );
    } catch (error) {
      console.error("Failed to save project context:", error);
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
      setProjectError("Nama project wajib diisi.");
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
      setProjectError("Gagal menyimpan project. Silakan coba lagi.");
    }
  }

  async function handleDeleteProject(id: string) {
    const confirmed = window.confirm(
      "Apakah kamu yakin ingin menghapus project ini?"
    );

    if (!confirmed) return;

    try {
      await deleteProject(id);
      await loadProjects();
    } catch (error) {
      console.error("Failed to delete project:", error);
      setProjectError("Gagal menghapus project.");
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
      setMemoryError("Judul dan isi memori wajib diisi.");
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
      setMemoryError("Gagal menyimpan memori. Silakan coba lagi.");
    }
  }
async function handleSaveKnowledge() {
    if (!title.trim() || !content.trim()) {
      setMemoryError("Judul dan isi dokumen wajib diisi.");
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
      setMemoryError("Gagal menyimpan dokumen. Silakan coba lagi.");
    }
  }

  async function handleDeleteMemory(id: string) {
    if (!window.confirm("Apakah kamu yakin ingin menghapus memori ini?")) {
      return;
    }

    try {
      await deleteMemory(id);
      await loadMemories();
    } catch (error) {
      console.error("Failed to delete memory:", error);
      setMemoryError("Gagal menghapus memori.");
    }
  }

  async function handleDeleteKnowledge(id: string) {
    if (!window.confirm("Apakah kamu yakin ingin menghapus dokumen ini?")) {
      return;
    }

    try {
      await deleteKnowledgeItem(id);
      await loadKnowledgeItems();
    } catch (error) {
      console.error("Failed to delete knowledge item:", error);
      setMemoryError("Gagal menghapus dokumen.");
    }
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
      setConnectionError("Nama koneksi wajib diisi.");
      return;
    }

    setSavingConnection(true);
    setConnectionError("");

    try {
      let connectionId = editingConnectionId;

      if (editingConnectionId) {
        await updateAIConnection(
          editingConnectionId,
          connectionProvider,
          connectionName.trim(),
          connectionBaseUrl.trim() || null,
          connectionModel.trim() || null
        );
      } else {
        connectionId = await addAIConnection(
          connectionProvider,
          connectionName.trim(),
          connectionBaseUrl.trim() || null,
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
      setConnectionError("Gagal menyimpan koneksi AI atau API Key.");
    } finally {
      setSavingConnection(false);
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
      setConnectionError("Gagal mengubah status koneksi.");
    }
  }

  async function handleDeleteConnection(id: string) {
    if (!window.confirm("Apakah kamu yakin ingin menghapus koneksi ini?")) {
      return;
    }

    try {
      await deleteAIConnection(id);
      await loadAIConnections();
    } catch (error) {
      console.error("Failed to delete AI connection:", error);
      setConnectionError("Gagal menghapus koneksi.");
    }
  }

  async function handlePlaygroundSend() {
    const prompt = playgroundPrompt.trim();

    if (!prompt || playgroundLoading) return;

    if (!playgroundConnectionId) {
      setPlaygroundError("Pilih AI connection terlebih dahulu.");
      return;
    }

    const selectedConnection = aiConnections.find(
      (connection) => connection.id === playgroundConnectionId
    );

    if (!selectedConnection) {
      setPlaygroundError("AI connection tidak ditemukan.");
      return;
    }

    if (selectedConnection.is_active !== 1) {
      setPlaygroundError("AI connection ini tidak aktif.");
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
          : "Gagal mengirim pesan ke AI."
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
    connecting: "Connecting to local database...",
    ready: "Local database is connected. Your data is stored on this device.",
    error: "Unable to connect to the local database. Check the application logs.",
  };

  return (
    <main className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">N</div>
          <div>
            <strong>AI NEXUS</strong>
            <span>LOCAL WORKSPACE</span>
          </div>
        </div>

        <div className="workspace-label">WORKSPACE</div>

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
            <i /> LOCAL MODE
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
                      ? "ERROR"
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
                  className="module-card"
                  onClick={() => setActive("memory")}
                  style={{ textAlign: "left", color: "inherit", cursor: "pointer", font: "inherit", border: 0, width: "100%" }}
                >
                  <span className="module-icon">
                    <Brain size={23} />
                  </span>
                  <h3>{t("overview.memory.title")}</h3>
                  <p>
                    {t('overview.memory.description')}
                  </p>
                  <strong>{memories.length} {t('overview.memory.saved')}</strong>
                  <span className="module-state">OPEN MODULE →</span>
                </button>

                <button
                  type="button"
                  className="module-card"
                  onClick={() => setActive("knowledge")}
                  style={{ textAlign: "left", color: "inherit", cursor: "pointer", font: "inherit", border: 0, width: "100%" }}
                >
                  <span className="module-icon">
                    <Library size={23} />
                  </span>
                  <h3>{t("overview.knowledge.title")}</h3>
                  <p>
                    {t('overview.knowledge.description')}
                  </p>
                  <strong>{knowledgeItems.length} {t('overview.knowledge.saved')}</strong>
                  <span className="module-state">OPEN MODULE →</span>
                </button>

                <button
                  type="button"
                  className="module-card"
                  onClick={() => setActive("connections")}
                  style={{ textAlign: "left", color: "inherit", cursor: "pointer", font: "inherit", border: 0, width: "100%" }}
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
                  <span className="module-state">OPEN MODULE →</span>
                </button>
                <button
                  type="button"
                  className="module-card"
                  onClick={() => setActive("transfers")}
                  style={{ textAlign: "left", color: "inherit", cursor: "pointer", font: "inherit", border: 0, width: "100%" }}
                >
                  <span className="module-icon">
                    <ArrowLeftRight size={23} />
                  </span>
                  <h3>{t("overview.transfers.title")}</h3>
                  <p>
                    {t("overview.transfers.description")}
                  </p>
                  <span className="module-state">OPEN MODULE →</span>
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
                    {t('projects.empty.createFirst')} to organize context, knowledge,
                    and AI collaboration in one place.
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
                        {project.description || "{t('projects.noDescription')}"}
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
                    <p>{selectedProject.description || "{t('projects.noDescription')}"}</p>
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
                      Import Context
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
                              style={{
                                display: "inline",
                                marginRight: 7,
                                verticalAlign: "middle",
                              }}
                            />
                          )}
                          {item.title}
                        </h3>

                        <p>{item.content}</p>

                        {!isMemory &&
                          (item as KnowledgeItem).source && (
                            <span>
                              Source: {(item as KnowledgeItem).source}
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
                      setConnectionProvider(event.target.value)
                    }
                  >
                    <option value="OpenAI Compatible">
                      OpenAI Compatible
                    </option>
                    <option value="OpenAI">OpenAI</option>
                    <option value="Anthropic">Anthropic</option>
                    <option value="Google AI">Google AI</option>
                    <option value="Ollama">Ollama (Local)</option>
                    <option value="Custom">Custom Provider</option>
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
                    placeholder={t("connections.url.placeholder")}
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
                    placeholder={t("connections.model.placeholder")}
                  />

                  <label htmlFor="connection-api-key">
                    API Key
                  </label>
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
                    <p className="memory-success">
                      {t("connections.apiKey.saved")}
                    </p>
                  )}

                  {connectionError && (
                    <p className="memory-error">{connectionError}</p>
                  )}

                  <div className="memory-form-actions">
                    <button
                      className="memory-cancel-button"
                      onClick={closeConnectionForm}
                    >
                      {t("common.cancel")}
                    </button>

                    <button
                      className="memory-save-button"
                      onClick={handleSaveConnection}
                    >
                      <Save size={15} />
                      {editingConnectionId
                        ? t("library.saveChanges")
                        : t("connections.save")}
                    </button>
                  </div>
                </div>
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
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 7,
                            marginTop: 8,
                            padding: "5px 10px",
                            borderRadius: 20,
                            fontSize: 11,
                            fontWeight: 700,
                            letterSpacing: "0.6px",
                            color: connection.is_active === 1 ? "#4ade80" : "#a1a1aa",
                            background: connection.is_active === 1
                              ? "rgba(74, 222, 128, 0.12)"
                              : "rgba(161, 161, 170, 0.12)",
                            border: `1px solid ${connection.is_active === 1 ? "rgba(74, 222, 128, 0.3)" : "rgba(161, 161, 170, 0.25)"}`,
                          }}
                        >
                          <span
                            style={{
                              width: 7,
                              height: 7,
                              borderRadius: "50%",
                              background: connection.is_active === 1 ? "#4ade80" : "#a1a1aa",
                            }}
                          />
                          {connection.is_active === 1 ? t("connections.active") : t("connections.inactive")}
                        </span>
                      </div>

                      <div className="memory-item-actions">
                        <button
                          type="button"
                          onClick={() => handleToggleConnection(connection)}
                          aria-label={connection.is_active === 1 ? t("connections.disable.label") : t("connections.enable.labelActive")}
                          title={connection.is_active === 1 ? t("connections.disable.label") : t("connections.enable.labelActive")}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 7,
                            padding: "8px 12px",
                            borderRadius: 8,
                            border: `1px solid ${connection.is_active === 1 ? "#854d0e" : "#166534"}`,
                            background: connection.is_active === 1 ? "rgba(234, 179, 8, 0.12)" : "rgba(34, 197, 94, 0.12)",
                            color: connection.is_active === 1 ? "#facc15" : "#4ade80",
                            cursor: "pointer",
                            fontSize: 12,
                            fontWeight: 700,
                          }}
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
          AI NEXUS <span>{"\u00B7"}</span> OPEN SOURCE PROJECT
          <span>{"\u00B7"}</span> CONNECT KNOWLEDGE. EMPOWER EVERY AI.
        </footer>
      </section>
    </main>
  );
}
