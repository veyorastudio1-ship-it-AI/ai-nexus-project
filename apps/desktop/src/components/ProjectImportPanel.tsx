import { useState } from "react";
import {
  FileText,
  ClipboardPaste,
  Eye,
  Pencil,
  Trash2,
  FilePlus2,
  X,
} from "lucide-react";
import { open } from "@tauri-apps/plugin-dialog";
import { readTextFile, stat } from "@tauri-apps/plugin-fs";
import { getAppSetting } from "../lib/database";
import { mergeConfirmedContext, type ProjectContextDraft } from "../lib/projectContextMerge";
import { extractContextCandidates, type ContextCandidate, type ContextCategory } from "../lib/contextExtractor";
import type { Language } from "../i18n";
const SUPPORTED_IMPORT_EXTENSIONS = new Set([
  "txt", "md", "json", "js", "ts",
  "tsx", "jsx", "css", "py", "html", "sql"
]);

interface ProjectImportPanelProps {
  language?: Language;
  onClose?: () => void;
  existingContext: ProjectContextDraft;
  onApplyContext: (draft: ProjectContextDraft) => Promise<void>;
}

export default function ProjectImportPanel({
  language = "en",
  onClose,
  existingContext,
  onApplyContext,
}: ProjectImportPanelProps) {
  const isId = language === "id";
  const tr = (enText: string, idText: string) => (isId ? idText : enText);
  const [sourceName, setSourceName] = useState("");
  const [sourceContent, setSourceContent] = useState("");
  const [previewMode, setPreviewMode] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<
    {
      path: string;
      name: string;
      content?: string;
      status: "pending" | "reading" | "success" | "error";
      error?: string;
      size?: number;
    }[]
  >([]);
  const [isReadingFiles, setIsReadingFiles] = useState(false);
  const [extractionMode, setExtractionMode] = useState(false);
  const [reviewComplete, setReviewComplete] = useState(false);
  const [contextCandidates, setContextCandidates] = useState<ContextCandidate[]>([]);
  const [integrationPreview, setIntegrationPreview] = useState(false);
  const [replaceObjective, setReplaceObjective] = useState(false);
  const [isApplyingContext, setIsApplyingContext] = useState(false);
  const [applyContextError, setApplyContextError] = useState("");

  const wordCount = sourceContent.trim()
    ? sourceContent.trim().split(/\s+/).length
    : 0;

  function formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  async function handleSelectFiles() {
    try {
      const selected = await open({
        multiple: true,
        directory: false,
        filters: [
          {
            name: "Supported Project Files",
            extensions: [
              "txt", "md", "json", "js", "ts",
              "tsx", "jsx", "css", "py", "html", "sql"
            ],
          },
        ],
      });

      if (!selected) return;

      const paths = Array.isArray(selected) ? selected : [selected];
     const existing = new Set(
  selectedFiles.map((file) => file.path.toLowerCase())
);

const duplicatePaths = paths.filter((path) =>
  existing.has(path.toLowerCase())
);

const additions = paths
  .filter((path) => !existing.has(path.toLowerCase()))
  .map((path) => ({
    path,
    name: path.split(/[\\/]/).pop() || path,
    status: "pending" as const,
  }));

if (additions.length > 0) {
  setSelectedFiles((current) => [...current, ...additions]);
}

if (duplicatePaths.length > 0) {
  window.alert(
    isId
      ? `${duplicatePaths.length} file duplikat dilewati karena sudah ditambahkan.`
      : `${duplicatePaths.length} duplicate file(s) skipped. The selected file(s) have already been added.`
  );
}
    } catch (error) {
      console.error("File selection failed:", error);
      window.alert(
        tr(
          "Unable to open the file picker. Please try again.",
          "Gagal membuka pemilih file. Silakan coba lagi."
        )
      );
    }
  }

  async function handleReadFiles() {
    if (isReadingFiles) return;

    setIsReadingFiles(true);

    try {
      const savedLimit = await getAppSetting("max_import_file_size_mb");
      const parsedLimit = Number(savedLimit);
      const maxFileSizeMb =
        Number.isInteger(parsedLimit) &&
        parsedLimit >= 1 &&
        parsedLimit <= 1024
          ? parsedLimit
          : 50;

      const maxFileSizeBytes = maxFileSizeMb * 1024 * 1024;

      for (const file of selectedFiles) {
        if (file.status === "success") continue;

        setSelectedFiles((current) =>
          current.map((item) =>
            item.path === file.path
              ? { ...item, status: "reading", error: undefined }
              : item
          )
        );

        try {
          const extension = file.name.includes(".")
            ? file.name.split(".").pop()?.toLowerCase() ?? ""
            : "";

          if (!SUPPORTED_IMPORT_EXTENSIONS.has(extension)) {
            throw new Error(
              `Unsupported file extension: ${extension ? "." + extension : "(none)"}`
            );
          }

          const fileInfo = await stat(file.path);

          if (fileInfo.size > maxFileSizeBytes) {
            throw new Error(
              `File exceeds the ${maxFileSizeMb} MB size limit.`
            );
          }

          const content = await readTextFile(file.path);

          if (content.includes("\0")) {
            throw new Error("Binary files are not supported.");
          }

          if (!content.trim()) {
             throw new Error("File is empty. Please select a file with content.");
          }

          setSelectedFiles((current) =>
            current.map((item) =>
              item.path === file.path
                ? {
                    ...item,
                    content,
                    size: fileInfo.size,
                    status: "success",
                    error: undefined,
                  }
                : item
            )
          );
        } catch (error) {
          const message =
            error instanceof Error
              ? error.message
              : "Unable to read this file.";

          setSelectedFiles((current) =>
            current.map((item) =>
              item.path === file.path
                ? {
                    ...item,
                    status: "error",
                    error: message,
                  }
                : item
            )
          );
        }
      }
    } catch (error) {
      console.error("File reading process failed:", error);
      window.alert(tr("Unable to process selected files. Please try again.", "Gagal memproses file yang dipilih. Silakan coba lagi."));
    } finally {
      setIsReadingFiles(false);
    }
  }
  function handleRemoveFile(path: string) {
    setSelectedFiles((current) =>
      current.filter((file) => file.path !== path)
    );
  }

  function handleClear() {
    setSourceName("");
    setSourceContent("");
    setSelectedFiles([]);
    setPreviewMode(false);
    setExtractionMode(false);
    setReviewComplete(false);
    setContextCandidates([]);
  }


  function handleExtractContext() {
    const sources: { name: string; content: string }[] = [];

    if (sourceContent.trim()) {
      sources.push({
        name: sourceName.trim() || "Pasted Content",
        content: sourceContent,
      });
    }

    for (const file of selectedFiles) {
      if (file.status === "success" && file.content?.trim()) {
        sources.push({
          name: file.name,
          content: file.content,
        });
      }
    }

    const extracted = sources.flatMap((source) =>
      extractContextCandidates(source.content, source.name)
    );

    setContextCandidates(extracted);
    setExtractionMode(true);
    setReviewComplete(false);
  }

  function updateCandidateStatus(
    candidateId: string,
    status: ContextCandidate["status"]
  ) {
    setContextCandidates((current) =>
      current.map((candidate) =>
        candidate.id === candidateId
          ? { ...candidate, status }
          : candidate
      )
    );
  }

  const contextDraft = mergeConfirmedContext(
    existingContext,
    contextCandidates,
    replaceObjective
  );

  async function handleApplyContext() {
    if (isApplyingContext) return;

    setIsApplyingContext(true);
    setApplyContextError("");

    try {
      await onApplyContext(contextDraft);
      setIntegrationPreview(false);
      setReviewComplete(true);
    } catch (error) {
      console.error("Failed to apply Project Context:", error);
      setApplyContextError(
        error instanceof Error ? error.message : tr("Failed to save Project Context.", "Gagal menyimpan Konteks Proyek.")
      );
    } finally {
      setIsApplyingContext(false);
    }
  }
  function getCategoryLabel(category: ContextCategory): string {
    const labels: Record<ContextCategory, string> = {
      objective: tr("Objective", "Tujuan"),
      background: tr("Background", "Latar Belakang"),
      instruction: tr("Instruction", "Instruksi"),
      decision: tr("Decision", "Keputusan"),
      requirement: tr("Requirement", "Kebutuhan"),
      constraint: tr("Constraint", "Batasan"),
      progress: tr("Progress", "Progres"),
      pending_task: tr("Pending Task", "Tugas Tertunda"),
      issue_risk: tr("Issue / Risk", "Masalah / Risiko"),
      next_action: tr("Next Action", "Langkah Selanjutnya"),
      technical_context: tr("Technical Context", "Konteks Teknis"),
    };

    return labels[category];
  }
  return (
    <section className="project-import-panel">
      <div className="project-import-header">
        <div className="project-import-title">
          <div className="project-import-icon">
            <FileText size={22} />
          </div>
          <div>
            <h2>{tr("Import Project Context", "Impor Konteks Proyek")}</h2>
            <p>
              Bring existing conversations, notes, or documentation
              into this project.
            </p>
          </div>
        </div>
      </div>

      {!previewMode ? (
        <div className="project-import-form">
          <div className="project-import-field">
            <label htmlFor="project-import-source">
              {tr("Source Name", "Nama Sumber")}
            </label>
            <input
              id="project-import-source"
              type="text"
              value={sourceName}
              onChange={(event) => setSourceName(event.target.value)}
              placeholder={tr("e.g. ChatGPT conversation, Project notes", "Contoh: Percakapan ChatGPT, catatan proyek")}
            />
          </div>

          <div className="project-import-field">
            <label>{tr("Project Files", "File Proyek")}</label>
            <div className="project-import-file-picker">
              <button
                type="button"
                className="project-import-secondary-button"
                onClick={() => void handleSelectFiles()}
                disabled={isReadingFiles}
              >
                <FilePlus2 size={16} />
                {tr("Select Files", "Pilih File")}
              </button>

              <span className="project-import-file-count">
                {selectedFiles.length} {tr("files selected", "file dipilih")}
              </span>
            </div>

            {selectedFiles.length > 0 && (
              <>
                <div className="project-import-file-list">
                  {selectedFiles.map((file) => (
                    <div className="project-import-file-item" key={file.path}>
                      <span>
                        <FileText size={15} />
                        <span className="project-import-file-details">
                          <strong>{file.name}</strong>
                          <small>
                            {file.status === "pending" && tr("Pending", "Menunggu")}
                            {file.status === "reading" && tr("Reading...", "Membaca...")}
                            {file.status === "success" &&
                              `Read successfully · ${formatFileSize(file.size ?? 0)}`}
                            {file.status === "error" && tr("Failed", "Gagal")}
                          </small>
                          {file.error && (
                            <small className="project-import-file-error">
                              {file.error}
                            </small>
                          )}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveFile(file.path)}
                        aria-label={`Remove ${file.name}`}
                        title={tr("Remove file", "Hapus file")}
                        disabled={isReadingFiles}
                      >
                        <X size={15} />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="project-import-file-actions">
                  <button
                    type="button"
                    className="project-import-secondary-button"
                    onClick={() => void handleReadFiles()}
                    disabled={
                      isReadingFiles ||
                      !selectedFiles.some((file) => file.status !== "success")
                    }
                  >
                    {isReadingFiles
                      ? tr("Reading Files...", "Membaca File...")
                      : selectedFiles.some((file) => file.status === "error")
                        ? tr("Retry Failed Files", "Coba Ulang File Gagal")
                        : tr("Read Files", "Baca File")}
                  </button>
                </div>
              </>
            )}
          </div>

          <div className="project-import-field">
            <label htmlFor="project-import-content">
              {tr("Imported Content", "Konten Impor")}
            </label>

            <div className="project-import-textarea-wrapper">
              <div className="project-import-textarea-toolbar">
                <span>
                  <ClipboardPaste size={15} />
                  {tr("Paste your content below", "Tempel konten Anda di bawah")}
                </span>
              </div>

              <textarea
                id="project-import-content"
                value={sourceContent}
                onChange={(event) => setSourceContent(event.target.value)}
                placeholder="Paste your previous AI conversation, project documentation, notes, decisions, progress, or other relevant context here..."
                rows={12}
              />
            </div>

            <div className="project-import-meta">
              <span>{wordCount.toLocaleString()} words</span>
              <span>{sourceContent.length.toLocaleString()} characters</span>
            </div>
          </div>

          <div className="project-import-actions">
            {onClose && (
              <button
                type="button"
                className="project-import-secondary-button"
                onClick={onClose}
              >
                {tr("Cancel", "Batal")}
              </button>
            )}

            <button
              type="button"
              className="project-import-secondary-button"
              onClick={handleClear}
              disabled={isReadingFiles || (!sourceName && !sourceContent && selectedFiles.length === 0)}
            >
              <Trash2 size={15} />
              {tr("Clear", "Bersihkan")}
            </button>

            <button
              type="button"
              className="project-import-primary-button"
              onClick={() => setPreviewMode(true)}
              disabled={
                isReadingFiles ||
                (!sourceContent.trim() && !selectedFiles.some((file) => file.status === "success"))
              }
            >
              <Eye size={16} />
              {tr("Review Import", "Tinjau Impor")}
            </button>
          </div>
        </div>
      ) : extractionMode ? (
        <div className="project-import-preview">
          <div className="project-import-preview-header">
            <div>
              <h3>{tr("Context Extraction Review", "Tinjauan Ekstraksi Konteks")}</h3>
              <p>{tr("Review extracted information before it can be used in this project.", "Tinjau informasi yang diekstrak sebelum digunakan dalam proyek ini.")}</p>
            </div>
            <button
              type="button"
              className="project-import-secondary-button"
              onClick={() => {
                setExtractionMode(false);
                setReviewComplete(false);
              }}
            >
              <Pencil size={15} />
              {tr("Back to Preview", "Kembali ke Pratinjau")}
            </button>
          </div>

          <div className="project-import-preview-info">
            <div>
              <span className="project-import-label">{tr("Candidates Found", "Kandidat Ditemukan")}</span>
              <strong>{contextCandidates.length}</strong>
            </div>
            <div>
              <span className="project-import-label">{tr("Confirmed", "Dikonfirmasi")}</span>
              <strong>{contextCandidates.filter((item) => item.status === "confirmed").length}</strong>
            </div>
            <div>
              <span className="project-import-label">{tr("Rejected", "Ditolak")}</span>
              <strong>{contextCandidates.filter((item) => item.status === "rejected").length}</strong>
            </div>
            <div>
              <span className="project-import-label">{tr("Needs Review", "Perlu Tinjauan")}</span>
              <strong>{contextCandidates.filter((item) => item.status === "needs_review").length}</strong>
            </div>
          </div>

          {reviewComplete && (
            <div className="project-import-preview-source">
              <h4>{tr("Review Completed", "Tinjauan Selesai")}</h4>
              <p>
                {contextCandidates.filter((item) => item.status === "confirmed").length} candidates confirmed.
                {" "}
                {contextCandidates.filter((item) => item.status === "rejected").length} rejected.
                {" "}
                {contextCandidates.filter((item) => item.status === "needs_review").length} still need review.
              </p>
              <p>{tr("Nothing has been saved to Project Context yet.", "Belum ada yang disimpan ke Konteks Proyek.")}</p>
            </div>
          )}

          {contextCandidates.length === 0 ? (
            <div className="project-import-preview-source">
              <h4>{tr("No Context Candidates Found", "Tidak Ada Kandidat Konteks")}</h4>
              <p>
                The local extraction rules did not identify any matching information.
                You can return to the preview and edit your source content.
              </p>
            </div>
          ) : (
            <div className="project-import-preview-content">
              {contextCandidates.map((candidate) => (
                <section
                  className="project-import-preview-source"
                  key={candidate.id}
                >
                  <div className="project-import-preview-header">
                    <div>
                      <h4>{getCategoryLabel(candidate.category)}</h4>
                      <p className="project-import-preview-file-meta">
                        Source: {candidate.source}
                      </p>
                    </div>
                    <strong>
                      {candidate.status === "confirmed" && tr("Confirmed", "Dikonfirmasi")}
                      {candidate.status === "rejected" && tr("Rejected", "Ditolak")}
                      {candidate.status === "needs_review" && tr("Needs Review", "Perlu Tinjauan")}
                    </strong>
                  </div>

                  <p>{candidate.content}</p>

                  <div className="project-import-file-actions">
                    <button
                      type="button"
                      className="project-import-secondary-button"
                      onClick={() => updateCandidateStatus(candidate.id, "confirmed")}
                    >
                      {tr("Confirm", "Konfirmasi")}
                    </button>
                    <button
                      type="button"
                      className="project-import-secondary-button"
                      onClick={() => updateCandidateStatus(candidate.id, "rejected")}
                    >
                      {tr("Reject", "Tolak")}
                    </button>
                    <button
                      type="button"
                      className="project-import-secondary-button"
                      onClick={() => updateCandidateStatus(candidate.id, "needs_review")}
                    >
                      Reset
                    </button>
                  </div>
                </section>
              ))}
            </div>
          )}

          <div className="project-import-actions">
            <button
              type="button"
              className="project-import-secondary-button"
              onClick={() => setReviewComplete(false)}
            >
              {tr("Continue Reviewing", "Lanjutkan Tinjauan")}
            </button>
            <button
              type="button"
              className="project-import-primary-button"
              onClick={() => { setReviewComplete(true); setIntegrationPreview(true); setApplyContextError(""); }}
              disabled={contextCandidates.length === 0}
            >
              {tr("Preview Project Context", "Pratinjau Konteks Proyek")}
            </button>
          </div>
        </div>
      ) : integrationPreview ? (
        <div className="project-import-preview">
          <div className="project-import-preview-header">
            <div>
              <h3>{tr("Project Context Integration Preview", "Pratinjau Integrasi Konteks Proyek")}</h3>
              <p>{tr("Review the merged context before saving it to your project.", "Tinjau konteks gabungan sebelum menyimpannya ke proyek.")}</p>
            </div>
            <button
              type="button"
              className="project-import-secondary-button"
              onClick={() => setIntegrationPreview(false)}
              disabled={isApplyingContext}
            >
              {tr("Back to Review", "Kembali ke Tinjauan")}
            </button>
          </div>

          {contextCandidates.some(
            (candidate) =>
              candidate.category === "objective" &&
              candidate.status === "confirmed"
          ) && existingContext.objective.trim() && (
            <div className="project-import-preview-source">
              <label>
                <input
                  type="checkbox"
                  checked={replaceObjective}
                  onChange={(event) => setReplaceObjective(event.target.checked)}
                  disabled={isApplyingContext}
                />
                {tr("Replace the existing Project Objective with the confirmed imported objective", "Ganti Tujuan Proyek yang ada dengan tujuan hasil impor yang dikonfirmasi")}
              </label>
            </div>
          )}

          <section className="project-import-preview-source">
            <h4>{tr("Project Objective", "Tujuan Proyek")}</h4>
            <pre>{contextDraft.objective || "(Empty)"}</pre>
          </section>

          <section className="project-import-preview-source">
            <h4>{tr("Project Background", "Latar Belakang Proyek")}</h4>
            <pre>{contextDraft.background || "(Empty)"}</pre>
          </section>

          <section className="project-import-preview-source">
            <h4>{tr("Project Instructions", "Instruksi Proyek")}</h4>
            <pre>{contextDraft.instructions || "(Empty)"}</pre>
          </section>

          {applyContextError && (
            <div className="project-import-file-error">
              {applyContextError}
            </div>
          )}

          <div className="project-import-actions">
            <button
              type="button"
              className="project-import-secondary-button"
              onClick={() => setIntegrationPreview(false)}
              disabled={isApplyingContext}
            >
              {tr("Cancel", "Batal")}
            </button>
            <button
              type="button"
              className="project-import-primary-button"
              onClick={() => void handleApplyContext()}
              disabled={isApplyingContext}
            >
              {isApplyingContext ? tr("Applying...", "Menerapkan...") : tr("Apply to Project Context", "Terapkan ke Konteks Proyek")}
            </button>
          </div>
        </div>
      ) : (
        <div className="project-import-preview">
          <div className="project-import-preview-header">
            <div>
              <h3>{tr("Import Preview", "Pratinjau Impor")}</h3>
              <p>{tr("Review your source before continuing.", "Tinjau sumber Anda sebelum melanjutkan.")}</p>
            </div>

            <button
              type="button"
              className="project-import-secondary-button"
              onClick={() => setPreviewMode(false)}
            >
              <Pencil size={15} />
              Edit
            </button>
          </div>

          <div className="project-import-preview-info">
            <div>
              <span className="project-import-label">{tr("Source", "Sumber")}</span>
              <strong>{sourceName.trim() || "Untitled Import"}</strong>
            </div>

            <div>
              <span className="project-import-label">{tr("Content", "Konten")}</span>
              <strong>
                {wordCount.toLocaleString()} words ·{" "}
                {sourceContent.length.toLocaleString()} characters
              </strong>
            </div>
          </div>

          <div className="project-import-preview-content">
            {sourceContent.trim() && (
              <section className="project-import-preview-source">
                <h4>{tr("Pasted Content", "Konten yang Ditempel")}</h4>
                <pre>{sourceContent}</pre>
              </section>
            )}

            {selectedFiles
              .filter((file) => file.status === "success")
              .map((file) => (
                <section
                  className="project-import-preview-source"
                  key={file.path}
                >
                  <h4>{file.name}</h4>
                  <p className="project-import-preview-file-meta">
                    {formatFileSize(file.size ?? 0)}
                  </p>
                  <pre>{file.content}</pre>
                </section>
              ))}
          </div>

          <div className="project-import-actions">
            <button
              type="button"
              className="project-import-secondary-button"
              onClick={() => setPreviewMode(false)}
            >
              {tr("Back to Edit", "Kembali ke Edit")}
            </button>

            <button
              type="button"
              className="project-import-primary-button"
              onClick={handleExtractContext}
            >
              {tr("Extract Context", "Ekstrak Konteks")}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}









