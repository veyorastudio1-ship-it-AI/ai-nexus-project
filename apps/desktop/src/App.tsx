
import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  Brain,
  Library,
  PlugZap,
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
  type MemoryItem,
  type KnowledgeItem,
  type AIConnection,
} from "./lib/database";

import {
  saveApiKey,
  deleteApiKey,
  hasApiKey,
} from "./lib/secureStorage";

type NavItem =
  | "overview"
  | "memory"
  | "knowledge"
  | "connections"
  | "settings";

type DatabaseStatus = "connecting" | "ready" | "error";

const navItems = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "memory", label: "Shared Memory", icon: Brain },
  { id: "knowledge", label: "Knowledge Library", icon: Library },
  { id: "connections", label: "AI Connections", icon: PlugZap },
  { id: "settings", label: "Settings", icon: Settings2 },
] as const;

export default function App() {
  const [active, setActive] = useState<NavItem>("overview");
  const [databaseStatus, setDatabaseStatus] =
    useState<DatabaseStatus>("connecting");

  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [knowledgeItems, setKnowledgeItems] = useState<KnowledgeItem[]>([]);
  const [aiConnections, setAIConnections] = useState<AIConnection[]>([]);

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

  async function loadMemories() {
    setMemories(await getMemories());
  }

  async function loadKnowledgeItems() {
    setKnowledgeItems(await getKnowledgeItems());
  }

  async function loadAIConnections() {
    setAIConnections(await getAIConnections());
  }

  useEffect(() => {
    let mounted = true;

    async function initialize() {
      try {
        await initDatabase();

        const [memoryData, knowledgeData, connectionData] =
          await Promise.all([
            getMemories(),
            getKnowledgeItems(),
            getAIConnections(),
          ]);

        if (mounted) {
          setMemories(memoryData);
          setKnowledgeItems(knowledgeData);
          setAIConnections(connectionData);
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

  const isMemory = active === "memory";
  const isKnowledge = active === "knowledge";
  const isConnections = active === "connections";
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
                {item.label}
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
            {navItems.find((item) => item.id === active)?.label}
          </div>

          <div className="profile">
            <span className="avatar">N</span>
            <span>AI Nexus</span>
          </div>
        </header>

        <div className="content">
          <div className="eyebrow">YOUR KNOWLEDGE, YOUR CONTROL</div>

          <h1>
            {active === "overview"
              ? "Your AI workspace."
              : navItems.find((item) => item.id === active)?.label}
          </h1>

          <p className="intro">
            A private foundation for organizing knowledge and sharing it with
            AI tools you choose.
          </p>
          {active === "overview" && (
            <>
              <div className="status-card">
                <div className="status-symbol">
                  <Sparkles size={24} strokeWidth={1.7} />
                </div>

                <div className="status-copy">
                  <strong>
                    {databaseStatus === "ready"
                      ? "Local database is ready"
                      : databaseStatus === "error"
                        ? "Database connection failed"
                        : "Initializing local database"}
                  </strong>
                  <span>{statusText[databaseStatus]}</span>
                </div>

                <span className="status-pill">
                  {databaseStatus === "ready"
                    ? "CONNECTED"
                    : databaseStatus === "error"
                      ? "ERROR"
                      : "CONNECTING"}
                </span>
              </div>

              <div className="section-heading">
                <div>
                  <h2>Core modules</h2>
                  <p>The building blocks of your personal AI context.</p>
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
                  <h3>Shared Memory</h3>
                  <p>
                    Keep useful facts and context in one place, ready for
                    approved AI connections.
                  </p>
                  <strong>{memories.length} saved memories</strong>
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
                  <h3>Knowledge Library</h3>
                  <p>
                    Organize documents and reference material under your
                    control.
                  </p>
                  <strong>{knowledgeItems.length} saved documents</strong>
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
                  <h3>AI Connections</h3>
                  <p>
                    Manage compatible AI provider configurations from one
                    local workspace.
                  </p>
                  <strong>
                    {aiConnections.length} connections · {aiConnections.filter((item) => item.is_active === 1).length} active
                  </strong>
                  <span className="module-state">OPEN MODULE →</span>
                </button>
              </div>

              <div className="note">
                <strong>Built in the open</strong>
                <span>Open-source project, built for everyone.</span>
              </div>
            </>
          )}

          {isLibraryModule && (
            <>
              <div className="memory-toolbar">
                <div className="memory-count">
                  <strong>{totalItems}</strong>
                  <span>
                    {isMemory ? "saved memories" : "saved documents"}
                  </span>
                </div>

                <button
                  className="memory-add-button"
                  onClick={openNewForm}
                >
                  <Plus size={16} />
                  {isMemory ? "Add memory" : "Add document"}
                </button>
              </div>

              <div className="memory-search">
                <Search size={17} />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={
                    isMemory
                      ? "Search your memories..."
                      : "Search your documents..."
                  }
                />
              </div>

              {showForm && (
                <div className="memory-form">
                  <div className="memory-form-heading">
                    <h2>
                      {editingId
                        ? isMemory
                          ? "Edit memory"
                          : "Edit document"
                        : isMemory
                          ? "Create new memory"
                          : "Add new document"}
                    </h2>

                    <button
                      className="memory-icon-button"
                      onClick={closeForm}
                      aria-label="Close form"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <label htmlFor="item-title">Title</label>
                  <input
                    id="item-title"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder="Enter title"
                    maxLength={150}
                  />

                  {!isMemory && (
                    <>
                      <label htmlFor="item-source">
                        Source (optional)
                      </label>
                      <input
                        id="item-source"
                        value={source}
                        onChange={(event) => setSource(event.target.value)}
                        placeholder="e.g. Website, book, personal notes"
                        maxLength={300}
                      />
                    </>
                  )}

                  <label htmlFor="item-content">
                    {isMemory ? "Content" : "Document content"}
                  </label>
                  <textarea
                    id="item-content"
                    value={content}
                    onChange={(event) => setContent(event.target.value)}
                    placeholder={
                      isMemory
                        ? "Write something worth remembering..."
                        : "Write or paste your knowledge here..."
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
                      Cancel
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
                        ? "Save changes"
                        : isMemory
                          ? "Save memory"
                          : "Save document"}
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
                        ? "No results found"
                        : isMemory
                          ? "No memories yet"
                          : "Your library is empty"}
                    </h2>

                    <p>
                      {search
                        ? "Try another search term."
                        : isMemory
                          ? "Save useful information here. Your memories stay in your local database."
                          : "Add documents, notes, and reference material to build your knowledge library."}
                    </p>

                    {!search && (
                      <button
                        className="memory-add-button"
                        onClick={openNewForm}
                      >
                        <Plus size={16} />
                        {isMemory
                          ? "Create your first memory"
                          : "Add your first document"}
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

                        <span>Created: {item.created_at}</span>
                      </div>

                      <div className="memory-item-actions">
                        <button
                          className="memory-icon-button"
                          onClick={() =>
                            isMemory
                              ? openEditMemory(item as MemoryItem)
                              : openEditKnowledge(item as KnowledgeItem)
                          }
                          aria-label="Edit"
                          title="Edit"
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
                          aria-label="Delete"
                          title="Delete"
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
                  <span>saved AI connections</span>
                </div>

                <button
                  className="memory-add-button"
                  onClick={openNewConnectionForm}
                >
                  <Plus size={16} />
                  Add connection
                </button>
              </div>

              <div className="memory-search">
                <Search size={17} />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search AI connections..."
                />
              </div>

              {connectionFormOpen && (
                <div className="memory-form">
                  <div className="memory-form-heading">
                    <h2>
                      {editingConnectionId
                        ? "Edit AI connection"
                        : "Add AI connection"}
                    </h2>

                    <button
                      className="memory-icon-button"
                      onClick={closeConnectionForm}
                      aria-label="Close form"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <label htmlFor="connection-provider">
                    Provider type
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
                    Connection name
                  </label>
                  <input
                    id="connection-name"
                    value={connectionName}
                    onChange={(event) =>
                      setConnectionName(event.target.value)
                    }
                    placeholder="e.g. My OpenAI Account"
                    maxLength={150}
                  />

                  <label htmlFor="connection-url">
                    Base URL (optional)
                  </label>
                  <input
                    id="connection-url"
                    value={connectionBaseUrl}
                    onChange={(event) =>
                      setConnectionBaseUrl(event.target.value)
                    }
                    placeholder="https://api.example.com/v1"
                  />

                  <label htmlFor="connection-model">
                    Model name (optional)
                  </label>
                  <input
                    id="connection-model"
                    value={connectionModel}
                    onChange={(event) =>
                      setConnectionModel(event.target.value)
                    }
                    placeholder="e.g. gpt-4o-mini"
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
                        ? "API Key tersimpan � isi untuk mengganti"
                        : "Masukkan API Key"
                    }
                    autoComplete="new-password"
                  />

                  {editingConnectionId && connectionHasApiKey && (
                    <p className="memory-success">
                      API Key sudah tersimpan dengan aman.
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
                      Cancel
                    </button>

                    <button
                      className="memory-save-button"
                      onClick={handleSaveConnection}
                    >
                      <Save size={15} />
                      {editingConnectionId
                        ? "Save changes"
                        : "Save connection"}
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
                        ? "No connections found"
                        : "No AI connections yet"}
                    </h2>
                    <p>
                      {search
                        ? "Try another search term."
                        : "Add an AI provider configuration to manage it from your local workspace."}
                    </p>

                    {!search && (
                      <button
                        className="memory-add-button"
                        onClick={openNewConnectionForm}
                      >
                        <Plus size={16} />
                        Add your first connection
                      </button>
                    )}
                  </div>
                ) : (
                  filteredConnections.map((connection) => (
                    <article className="memory-item" key={connection.id}>
                      <div className="memory-item-content">
                        <h3>{connection.display_name}</h3>
                        <p>
                          Provider: {connection.provider}
                        </p>
                        {connection.model && (
                          <span>Model: {connection.model}</span>
                        )}
                        {connection.base_url && (
                          <span>Base URL: {connection.base_url}</span>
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
                          {connection.is_active === 1 ? "ACTIVE" : "INACTIVE"}
                        </span>
                      </div>

                      <div className="memory-item-actions">
                        <button
                          type="button"
                          onClick={() => handleToggleConnection(connection)}
                          aria-label={connection.is_active === 1 ? "Disable connection" : "Enable connection"}
                          title={connection.is_active === 1 ? "Disable connection" : "Enable connection"}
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
                          {connection.is_active === 1 ? "Disable" : "Enable"}
                        </button>

                        <button
                          className="memory-icon-button"
                          onClick={() =>
                            openEditConnection(connection)
                          }
                          aria-label="Edit connection"
                          title="Edit"
                        >
                          <Pencil size={16} />
                        </button>

                        <button
                          className="memory-icon-button delete"
                          onClick={() =>
                            handleDeleteConnection(connection.id)
                          }
                          aria-label="Delete connection"
                          title="Delete"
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

          {active === "settings" && (
            <div className="empty-state">
              <span className="empty-icon">
                <Settings2 size={26} />
              </span>
              <h2>Settings is being prepared</h2>
              <p>
                Application preferences and configuration options will be
                developed in a later stage.
              </p>
              <button
                className="back-button"
                onClick={() => setActive("overview")}
              >
                Back to overview
              </button>
            </div>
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





