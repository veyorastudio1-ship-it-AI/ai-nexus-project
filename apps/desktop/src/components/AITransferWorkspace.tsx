
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowLeftRight,
  Plus,
  Save,
  Copy,
  Trash2,
  FileText,
  Check,
  Loader2,
} from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  getTransfers,
  addTransfer,
  updateTransfer,
  deleteTransfer,
  getProjectContext,
} from "../lib/database";

import type { AITransfer, TransferPackage, Project } from "../lib/database";

import {
  createEmptyTransferPackage,
  generateTransferPrompt,
} from "../lib/transferGenerator";

interface AITransferWorkspaceProps {
  projects: Project[];
  language?: "en" | "id";
  onBack: () => void;
}

const AI_OPTIONS = ["ChatGPT", "Claude", "Gemini", "Other"];

const PROJECT_CONTEXT_SECTION_HEADINGS = [
  "Decisions",
  "Requirements",
  "Constraints",
  "Progress",
  "Pending Tasks",
  "Issues & Risks",
  "Technical Context",
  "Next Action",
] as const;

function extractProjectContextSection(text: string, heading: string): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const normalize = (value: string) => value.trim().replace(/^#+\s*/, "").replace(/[:：]+$/, "").trim().toLowerCase();
  const target = normalize(heading);
  const start = lines.findIndex((line) => normalize(line) === target);
  if (start < 0) return "";

  const end = lines.findIndex((line, index) => index > start && PROJECT_CONTEXT_SECTION_HEADINGS.some((item) => normalize(line) === normalize(item)));
  return lines.slice(start + 1, end < 0 ? lines.length : end)
    .map((line) => line.replace(/^\s*(?:[-*+] |\d+[.)] )/, "").trim())
    .filter(Boolean)
    .join("\n");
}

function removeProjectContextSections(text: string, headings: readonly string[]): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const normalize = (value: string) => value.trim().replace(/^#+\s*/, "").replace(/[:：]+$/, "").trim().toLowerCase();
  const excluded = new Set(headings.map(normalize));
  const allHeadings = new Set(PROJECT_CONTEXT_SECTION_HEADINGS.map(normalize));
  const output: string[] = [];
  let skipSection = false;

  for (const line of lines) {
    const heading = normalize(line);
    if (allHeadings.has(heading)) {
      skipSection = excluded.has(heading);
      if (!skipSection) output.push(line);
      continue;
    }
    if (!skipSection) output.push(line);
  }

  return output.join("\n").trim();
}

const translations = {
  en: {
    eyebrow: "AI BRIDGE",
    title: "Transfer Workspace",
    description:
      "Move your work context from one AI to another without starting over.",
    newTransfer: "New Transfer",
    savedTransfers: "Saved Transfers",
    noTransfers: "No transfers yet",
    noTransfersDescription:
      "Create your first transfer package to move context between AI tools.",
    source: "Source AI",
    destination: "Destination AI",
    titleLabel: "Transfer Title",
    titlePlaceholder: "What are you transferring?",
    objective: "Objective",
    objectivePlaceholder: "What is the main goal of this work?",
    context: "Context",
    contextPlaceholder: "Paste relevant conversation, background, and information...",
    instructions: "Instructions",
    instructionsPlaceholder: "What should the receiving AI do?",
    constraints: "Constraints",
    constraintsPlaceholder: "Rules, preferences, limitations, or requirements...",
    progress: "Progress / Previous Work",
    progressPlaceholder: "What has already been completed?",
    nextAction: "Next Action",
    nextActionPlaceholder: "What should the receiving AI do next?",
    preview: "Transfer Package Preview",
    previewDescription: "This is the package that will be transferred to the destination AI.",
    save: "Save Draft",
    update: "Update Transfer",
    copy: "Copy Prompt",
    copied: "Copied!",
    back: "Back",
    delete: "Delete",
    untitled: "Untitled Transfer",
    saved: "Transfer saved successfully.",
    updated: "Transfer updated successfully.",
    deleted: "Transfer deleted.",
    saveError: "Unable to save transfer.",
    copyError: "Unable to copy. Please try again.",
    saving: "Saving...",
    emptyField: "Enter a transfer title first.",
    confirmDelete: "Delete this transfer? This action cannot be undone.",
    draft: "DRAFT",
    newLabel: "NEW TRANSFER",
    editLabel: "EDIT TRANSFER",
    selectAI: "Select AI",
  },
  id: {
    eyebrow: "AI BRIDGE",
    title: "Transfer Workspace",
    description:
      "Pindahkan konteks pekerjaan dari satu AI ke AI lain tanpa harus memulai dari awal.",
    newTransfer: "Transfer Baru",
    savedTransfers: "Transfer Tersimpan",
    noTransfers: "Belum ada transfer",
    noTransfersDescription:
      "Buat transfer package pertama untuk memindahkan konteks antar AI.",
    source: "AI Sumber",
    destination: "AI Tujuan",
    titleLabel: "Judul Transfer",
    titlePlaceholder: "Apa yang ingin dipindahkan?",
    objective: "Tujuan",
    objectivePlaceholder: "Apa tujuan utama pekerjaan ini?",
    context: "Konteks",
    contextPlaceholder: "Tempel percakapan, latar belakang, dan informasi yang relevan...",
    instructions: "Instruksi",
    instructionsPlaceholder: "Apa yang harus dikerjakan AI penerima?",
    constraints: "Batasan",
    constraintsPlaceholder: "Aturan, preferensi, batasan, atau persyaratan...",
    progress: "Progress / Pekerjaan Sebelumnya",
    progressPlaceholder: "Apa yang sudah diselesaikan?",
    nextAction: "Langkah Selanjutnya",
    nextActionPlaceholder: "Apa yang harus dilakukan AI penerima selanjutnya?",
    preview: "Preview Transfer Package",
    previewDescription: "Ini adalah paket konteks yang akan dikirim ke AI tujuan.",
    save: "Simpan Draft",
    update: "Perbarui Transfer",
    copy: "Salin Prompt",
    copied: "Tersalin!",
    back: "Kembali",
    delete: "Hapus",
    untitled: "Transfer Tanpa Judul",
    saved: "Transfer berhasil disimpan.",
    updated: "Transfer berhasil diperbarui.",
    deleted: "Transfer berhasil dihapus.",
    saveError: "Transfer gagal disimpan.",
    copyError: "Gagal menyalin. Silakan coba lagi.",
    saving: "Menyimpan...",
    emptyField: "Masukkan judul transfer terlebih dahulu.",
    confirmDelete: "Hapus transfer ini? Tindakan ini tidak dapat dibatalkan.",
    draft: "DRAFT",
    newLabel: "TRANSFER BARU",
    editLabel: "EDIT TRANSFER",
    selectAI: "Pilih AI",
  },
};

export default function AITransferWorkspace({
  projects,
  language = "id",
  onBack,
}: AITransferWorkspaceProps) {
  const t = translations[language];
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [isLoadingProjectContext, setIsLoadingProjectContext] = useState(false);

  const [transfers, setTransfers] = useState<AITransfer[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [sourceAI, setSourceAI] = useState("ChatGPT");
  const [destinationAI, setDestinationAI] = useState("Claude");
  const [customAIName, setCustomAIName] = useState("");
  const [customAIUrl, setCustomAIUrl] = useState("");
  const [packageData, setPackageData] = useState<TransferPackage>(
    createEmptyTransferPackage()
  );
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const selectedTransfer = useMemo(
    () => transfers.find((item) => item.id === selectedId) ?? null,
    [transfers, selectedId]
  );

  const generatedPrompt = useMemo(
    () => generateTransferPrompt(packageData),
    [packageData]
  );

  async function refreshTransfers() {
    const result = await getTransfers();
    setTransfers(result);
  }

  useEffect(() => {
    async function load() {
      try {
        await refreshTransfers();
      } catch (err) {
        console.error("Failed to load AI transfers:", err);
        setError(String(err));
      } finally {
        setLoading(false);
      }
    }

    void load();
  }, []);

  async function handleLoadProjectContext() {
    const project = projects.find((item) => item.id === selectedProjectId);

    if (!project) {
      setError(language === "id" ? "Pilih Project terlebih dahulu." : "Select a project first.");
      return;
    }

    const hasExistingData = Object.values(packageData).some(
      (value) => typeof value === "string" && value.trim().length > 0
    );

    if (hasExistingData) {
      const confirmed = window.confirm(
        language === "id"
          ? "Transfer memiliki data. Apakah Anda ingin menimpa data tersebut dengan Context Project?"
          : "Transfer contains data. Do you want to overwrite it with Project Context?"
      );
      if (!confirmed) return;
    }

    setIsLoadingProjectContext(true);
    setError("");
    setFeedback("");

    try {
      const projectContext = await getProjectContext(project.id);

      if (!projectContext) {
        setError(language === "id" ? "Project ini belum memiliki Context tersimpan." : "This project has no saved context yet.");
        return;
      }

      const extractedConstraints = extractProjectContextSection(projectContext.background, "Constraints");
      const extractedProgress = extractProjectContextSection(projectContext.background, "Progress");
      const extractedNextAction = extractProjectContextSection(projectContext.instructions, "Next Action");

      setPackageData((current) => ({
        ...current,
        title: project.name,
        objective: projectContext.objective || current.objective,
        context: removeProjectContextSections(projectContext.background, ["Constraints", "Progress"]) || current.context,
        instructions: removeProjectContextSections(projectContext.instructions, ["Next Action"]) || current.instructions,
        constraints: extractedConstraints || current.constraints,
        progress: extractedProgress || current.progress,
        next_action: extractedNextAction || current.next_action,
      }));

      setFeedback(language === "id" ? "Context Project berhasil dimuat." : "Project context loaded successfully.");
    } catch (err) {
      console.error("[AI Bridge] Failed to load Project Context:", err);
      setError(language === "id" ? "Gagal memuat Context Project." : "Failed to load Project Context.");
    } finally {
      setIsLoadingProjectContext(false);
    }
  }
  function startNewTransfer() {
    setSelectedId(null);
    setIsCreating(true);
    setSourceAI("ChatGPT");
    setDestinationAI("Claude");
    setCustomAIName("");
    setCustomAIUrl("");
    setPackageData(createEmptyTransferPackage());
    setFeedback("");
    setError("");
  }

  function openTransfer(transfer: AITransfer) {
    setSelectedId(transfer.id);
    setIsCreating(false);
    setSourceAI(transfer.source_ai || "ChatGPT");
    const savedDestination = transfer.destination_ai || "Claude";
    const isCustomAI = savedDestination.startsWith("Other (");

    setDestinationAI(isCustomAI ? "Other" : savedDestination);

    setCustomAIName(
      transfer.package_data.custom_ai_name ||
    (isCustomAI
      ? savedDestination.replace(/^Other \((.*)\)$/, "$1")
      : "")
);

setCustomAIUrl(transfer.package_data.custom_ai_url || "");

setPackageData(transfer.package_data);
    setFeedback("");
    setError("");
  }

  function updateField<K extends keyof TransferPackage>(
    field: K,
    value: TransferPackage[K]
  ) {
    setPackageData((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function closeEditor() {
    setSelectedId(null);
    setIsCreating(false);
    setPackageData(createEmptyTransferPackage());
    setFeedback("");
    setError("");
  }

  async function handleSave() {
    if (!packageData.title.trim()) {
      setError(t.emptyField);
      return;
    }

    setIsSaving(true);
    setError("");
    setFeedback("");

    const payload = {
  title: packageData.title.trim(),
  source_ai: sourceAI,
  destination_ai:
    destinationAI === "Other" && customAIName.trim()
      ? `Other (${customAIName.trim()})`
      : destinationAI,
  package_data: {
    ...packageData,
    custom_ai_name: destinationAI === "Other" ? customAIName.trim() : "",
    custom_ai_url: destinationAI === "Other" ? customAIUrl.trim() : "",
  },
  status: "draft" as const,
  transfer_method: "manual",
};

    try {
      if (selectedId) {
        await updateTransfer(selectedId, payload);
        setFeedback(t.updated);
      } else {
        const id = await addTransfer(payload);
        setSelectedId(id);
        setIsCreating(false);
        setFeedback(t.saved);
      }

      await refreshTransfers();
    } catch (err) {
      console.error("Failed to save AI transfer:", err);
      setError(t.saveError);
    } finally {
      setIsSaving(false);
    }
  }

  async function handleCopy() {
    setError("");
    setFeedback("");

    try {
      await navigator.clipboard.writeText(generatedPrompt);
      setFeedback(t.copied);
    } catch (err) {
      console.error("Clipboard copy failed:", err);
      setError(t.copyError);
    }
  }

  async function handleOpenDestination() {
  setError("");
  setFeedback("");

  const destinationURLs: Record<string, string> = {
  ChatGPT: "https://chatgpt.com",
  Claude: "https://claude.ai",
  Gemini: "https://gemini.google.com",
};

const url =
  destinationAI === "Other"
    ? customAIUrl.trim()
    : destinationURLs[destinationAI];

  if (!url) {
    setError(
      destinationAI === "Other"
        ? language === "id"
          ? "Masukkan URL AI kustom terlebih dahulu."
          : "Please enter a custom AI URL first."
        : language === "id"
          ? "AI tujuan tidak memiliki URL."
          : "Destination AI does not have a URL."
    );
    return;
  }

  if (destinationAI === "Other" && !/^https?:\/\//i.test(url)) {
    setError(
      language === "id"
        ? "URL harus diawali http:// atau https://"
        : "URL must start with http:// or https://"
    );
    return;
  }

  try {
    await openUrl(url);
  } catch (err) {
    console.error("Failed to open destination AI:", err);
    setError(
      language === "id"
        ? "Gagal membuka AI tujuan."
        : "Failed to open destination AI."
    );
  }
}

  async function handleDelete() {
    if (!selectedId || !window.confirm(t.confirmDelete)) return;

    try {
      await deleteTransfer(selectedId);
      await refreshTransfers();
      closeEditor();
      setFeedback(t.deleted);
    } catch (err) {
      console.error("Failed to delete AI transfer:", err);
      setError(t.saveError);
    }
  }

  const isEditorOpen = isCreating || Boolean(selectedTransfer);

  return (
    <div className="ai-bridge-workspace">
      <div className="ai-bridge-heading">
        <button className="ai-bridge-back" onClick={onBack}>
          <ArrowLeft size={15} />
          {t.back}
        </button>

        <div className="ai-bridge-eyebrow">
          <ArrowLeftRight size={13} />
          {t.eyebrow}
        </div>

        <h1>{t.title}</h1>
        <p className="ai-bridge-description">{t.description}</p>
      </div>

      {!isEditorOpen && (
        <div className="ai-bridge-list-section">
          <div className="ai-bridge-toolbar">
            <div>
              <h2>{t.savedTransfers}</h2>
              <span className="ai-bridge-count">
                {transfers.length} {language === "id" ? "transfer" : "transfers"}
              </span>
            </div>

            <button className="ai-bridge-primary-button" onClick={startNewTransfer}>
              <Plus size={15} />
              {t.newTransfer}
            </button>
          </div>

          {loading ? (
            <div className="ai-bridge-empty">
              <Loader2 size={22} className="ai-bridge-spinner" />
            </div>
          ) : transfers.length === 0 ? (
            <div className="ai-bridge-empty">
              <div className="ai-bridge-empty-icon">
                <ArrowLeftRight size={25} />
              </div>
              <h3>{t.noTransfers}</h3>
              <p>{t.noTransfersDescription}</p>
              <button className="ai-bridge-primary-button" onClick={startNewTransfer}>
                <Plus size={15} />
                {t.newTransfer}
              </button>
            </div>
          ) : (
            <div className="ai-bridge-transfer-list">
              {transfers.map((transfer) => (
                <button
                  key={transfer.id}
                  className="ai-bridge-transfer-item"
                  onClick={() => openTransfer(transfer)}
                >
                  <div className="ai-bridge-transfer-icon">
                    <FileText size={16} />
                  </div>

                  <div className="ai-bridge-transfer-info">
                    <strong>
                      {transfer.title || t.untitled}
                    </strong>
                    <span>
                      {transfer.source_ai || "—"} <ArrowLeftRight size={12} />{" "}
                      {transfer.destination_ai || "—"}
                    </span>
                  </div>

                  <span className="ai-bridge-status">{t.draft}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {isEditorOpen && (
        <div className="ai-bridge-editor">
          <div className="ai-bridge-editor-toolbar">
            <div>
              <span className="ai-bridge-editor-label">
                {selectedId ? t.editLabel : t.newLabel}
              </span>
              <h2>{packageData.title || t.untitled}</h2>
            </div>

            <button className="ai-bridge-secondary-button" onClick={closeEditor}>
              <ArrowLeft size={14} />
              {t.back}
            </button>
          </div>

          <div className="ai-bridge-ai-selectors">
            <label className="ai-bridge-field">
              <span>{t.source}</span>
              <select
                value={sourceAI}
                onChange={(e) => setSourceAI(e.target.value)}
              >
                {AI_OPTIONS.map((ai) => (
                  <option key={ai} value={ai}>
                    {ai}
                  </option>
                ))}
              </select>
            </label>

            <div className="ai-bridge-direction-icon">
              <ArrowLeftRight size={17} />
            </div>

            <label className="ai-bridge-field">
              <span>{t.destination}</span>
              <select
                value={destinationAI}
                onChange={(e) => setDestinationAI(e.target.value)}
              >
                {AI_OPTIONS.map((ai) => (
                  <option key={ai} value={ai}>
                    {ai}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {destinationAI === "Other" && (
  <div className="ai-bridge-form">
    <label className="ai-bridge-field">
      <span>{language === "id" ? "Nama AI Kustom" : "Custom AI Name"}</span>
      <input
        value={customAIName}
        onChange={(e) => setCustomAIName(e.target.value)}
        placeholder={language === "id" ? "Contoh: DeepSeek, Grok, Qwen..." : "e.g. DeepSeek, Grok, Qwen..."}
      />
    </label>

    <label className="ai-bridge-field">
      <span>{language === "id" ? "URL AI Kustom" : "Custom AI URL"}</span>
      <input
        type="url"
        value={customAIUrl}
        onChange={(e) => setCustomAIUrl(e.target.value)}
        placeholder="https://example.com"
      />
    </label>
  </div>
)}

          <div className="ai-bridge-form">
            <div className="ai-bridge-project-loader">
              <label className="ai-bridge-field">
                <span>{language === "id" ? "Sumber Konteks Proyek" : "Project Context Source"}</span>
                <select value={selectedProjectId} onChange={(e) => setSelectedProjectId(e.target.value)}>
                  <option value="">{language === "id" ? "Pilih Proyek..." : "Select Project..."}</option>
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>{project.name}</option>
                  ))}
                </select>
              </label>
              <button className="ai-bridge-secondary-button" type="button" onClick={handleLoadProjectContext} disabled={!selectedProjectId || isLoadingProjectContext}>
                {isLoadingProjectContext ? <Loader2 size={15} className="ai-bridge-spinner" /> : <FileText size={15} />}
                {isLoadingProjectContext ? (language === "id" ? "Memuat Konteks..." : "Loading Context...") : (language === "id" ? "Muat Konteks Proyek" : "Load Project Context")}
              </button>
            </div><label className="ai-bridge-field">
              <span>{t.titleLabel}</span>
              <input
                value={packageData.title}
                placeholder={t.titlePlaceholder}
                onChange={(e) => updateField("title", e.target.value)}
              />
            </label>

            <label className="ai-bridge-field">
              <span>{t.objective}</span>
              <textarea
                rows={3}
                value={packageData.objective}
                placeholder={t.objectivePlaceholder}
                onChange={(e) => updateField("objective", e.target.value)}
              />
            </label>

            <label className="ai-bridge-field">
              <span>{t.context}</span>
              <textarea
                rows={7}
                value={packageData.context}
                placeholder={t.contextPlaceholder}
                onChange={(e) => updateField("context", e.target.value)}
              />
            </label>

            <label className="ai-bridge-field">
              <span>{t.instructions}</span>
              <textarea
                rows={4}
                value={packageData.instructions}
                placeholder={t.instructionsPlaceholder}
                onChange={(e) => updateField("instructions", e.target.value)}
              />
            </label>

            <label className="ai-bridge-field">
              <span>{t.constraints}</span>
              <textarea
                rows={4}
                value={packageData.constraints}
                placeholder={t.constraintsPlaceholder}
                onChange={(e) => updateField("constraints", e.target.value)}
              />
            </label>

            <label className="ai-bridge-field">
              <span>{t.progress}</span>
              <textarea
                rows={4}
                value={packageData.progress}
                placeholder={t.progressPlaceholder}
                onChange={(e) => updateField("progress", e.target.value)}
              />
            </label>

            <label className="ai-bridge-field">
              <span>{t.nextAction}</span>
              <textarea
                rows={3}
                value={packageData.next_action}
                placeholder={t.nextActionPlaceholder}
                onChange={(e) => updateField("next_action", e.target.value)}
              />
            </label>
          </div>

          <div className="ai-bridge-preview-section">
            <div className="ai-bridge-preview-heading">
              <div>
                <h3>{t.preview}</h3>
                <p>{t.previewDescription}</p>
              </div>
              <FileText size={17} />
            </div>

            <pre className="ai-bridge-preview">{generatedPrompt}</pre>

            <button
              className="ai-bridge-secondary-button ai-bridge-copy-button"
              onClick={handleCopy}
            >
              {feedback === t.copied ? <Check size={15} /> : <Copy size={15} />}
              {feedback === t.copied ? t.copied : t.copy}
            </button>
          </div>

          {(feedback || error) && (
            <div className={`ai-bridge-feedback ${error ? "is-error" : ""}`}>
              {error || feedback}
            </div>
          )}

          <div className="ai-bridge-actions">
  {selectedId && (
    <button className="ai-bridge-danger-button" onClick={handleDelete}>
      <Trash2 size={14} />
      {t.delete}
    </button>
  )}

  <button
    className="ai-bridge-secondary-button"
    onClick={handleOpenDestination}
  >
    <ArrowLeftRight size={14} />
    {language === "id" ? "Buka AI Tujuan" : "Open Destination AI"}
  </button>

  <button
    className="ai-bridge-primary-button"
    onClick={handleSave}
    disabled={isSaving}
  >
    {isSaving ? (
      <Loader2 size={15} className="ai-bridge-spinner" />
    ) : (
      <Save size={15} />
    )}
    {isSaving ? t.saving : selectedId ? t.update : t.save}
  </button>
</div>
        </div>
      )}
    </div>
  );
}
