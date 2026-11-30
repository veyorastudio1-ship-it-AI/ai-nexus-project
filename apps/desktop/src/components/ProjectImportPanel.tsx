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
const SUPPORTED_IMPORT_EXTENSIONS = new Set([
  "txt", "md", "json", "js", "ts",
  "tsx", "jsx", "css", "py", "html", "sql"
]);

interface ProjectImportPanelProps {
  onClose?: () => void;
  existingContext: ProjectContextDraft;
  onApplyContext: (draft: ProjectContextDraft) => Promise<void>;
}

export default function ProjectImportPanel({
  onClose,
  existingContext,
  onApplyContext,
}: ProjectImportPanelProps) {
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
    `${duplicatePaths.length} duplicate file(s) skipped. ` +
    `The selected file(s) have already been added.`
  );
}
    } catch (error) {
      console.error("File selection failed:", error);
      window.alert("Unable to open the file picker. Please try again.");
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
      window.alert("Unable to process selected files. Please try again.");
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
        error instanceof Error ? error.message : "Failed to save Project Context."
      );
    } finally {
      setIsApplyingContext(false);
    }
  }
  function getCategoryLabel(category: ContextCategory): string {
    const labels: Record<ContextCategory, string> = {
      objective: "Objective",
      background: "Background",
      instruction: "Instruction",
      decision: "Decision",
      requirement: "Requirement",
      constraint: "Constraint",
      progress: "Progress",
      pending_task: "Pending Task",
      issue_risk: "Issue / Risk",
      next_action: "Next Action",
      technical_context: "Technical Context",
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
            <h2>Import Project Context</h2>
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
              Source Name
            </label>
            <input
              id="project-import-source"
              type="text"
              value={sourceName}
              onChange={(event) => setSourceName(event.target.value)}
              placeholder="e.g. ChatGPT conversation, Project notes"
            />
          </div>

          <div className="project-import-field">
            <label>Project Files</label>
            <div className="project-import-file-picker">
              <button
                type="button"
                className="project-import-secondary-button"
                onClick={() => void handleSelectFiles()}
                disabled={isReadingFiles}
              >
                <FilePlus2 size={16} />
                Select Files
              </button>

              <span className="project-import-file-count">
                {selectedFiles.length} files selected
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
                            {file.status === "pending" && "Pending"}
                            {file.status === "reading" && "Reading..."}
                            {file.status === "success" &&
                              `Read successfully · ${formatFileSize(file.size ?? 0)}`}
                            {file.status === "error" && "Failed"}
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
                        title="Remove file"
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
                      ? "Reading Files..."
                      : selectedFiles.some((file) => file.status === "error")
                        ? "Retry Failed Files"
                        : "Read Files"}
                  </button>
                </div>
              </>
            )}
          </div>

          <div className="project-import-field">
            <label htmlFor="project-import-content">
              Imported Content
            </label>

            <div className="project-import-textarea-wrapper">
              <div className="project-import-textarea-toolbar">
                <span>
                  <ClipboardPaste size={15} />
                  Paste your content below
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
                Cancel
              </button>
            )}

            <button
              type="button"
              className="project-import-secondary-button"
              onClick={handleClear}
              disabled={isReadingFiles || (!sourceName && !sourceContent && selectedFiles.length === 0)}
            >
              <Trash2 size={15} />
              Clear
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
              Review Import
            </button>
          </div>
        </div>
      ) : extractionMode ? (
        <div className="project-import-preview">
          <div className="project-import-preview-header">
            <div>
              <h3>Context Extraction Review</h3>
              <p>Review extracted information before it can be used in this project.</p>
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
              Back to Preview
            </button>
          </div>

          <div className="project-import-preview-info">
            <div>
              <span className="project-import-label">Candidates Found</span>
              <strong>{contextCandidates.length}</strong>
            </div>
            <div>
              <span className="project-import-label">Confirmed</span>
              <strong>{contextCandidates.filter((item) => item.status === "confirmed").length}</strong>
            </div>
            <div>
              <span className="project-import-label">Rejected</span>
              <strong>{contextCandidates.filter((item) => item.status === "rejected").length}</strong>
            </div>
            <div>
              <span className="project-import-label">Needs Review</span>
              <strong>{contextCandidates.filter((item) => item.status === "needs_review").length}</strong>
            </div>
          </div>

          {reviewComplete && (
            <div className="project-import-preview-source">
              <h4>Review Completed</h4>
              <p>
                {contextCandidates.filter((item) => item.status === "confirmed").length} candidates confirmed.
                {" "}
                {contextCandidates.filter((item) => item.status === "rejected").length} rejected.
                {" "}
                {contextCandidates.filter((item) => item.status === "needs_review").length} still need review.
              </p>
              <p>Nothing has been saved to Project Context yet.</p>
            </div>
          )}

          {contextCandidates.length === 0 ? (
            <div className="project-import-preview-source">
              <h4>No Context Candidates Found</h4>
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
                      {candidate.status === "confirmed" && "Confirmed"}
                      {candidate.status === "rejected" && "Rejected"}
                      {candidate.status === "needs_review" && "Needs Review"}
                    </strong>
                  </div>

                  <p>{candidate.content}</p>

                  <div className="project-import-file-actions">
                    <button
                      type="button"
                      className="project-import-secondary-button"
                      onClick={() => updateCandidateStatus(candidate.id, "confirmed")}
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      className="project-import-secondary-button"
                      onClick={() => updateCandidateStatus(candidate.id, "rejected")}
                    >
                      Reject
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
              Continue Reviewing
            </button>
            <button
              type="button"
              className="project-import-primary-button"
              onClick={() => { setReviewComplete(true); setIntegrationPreview(true); setApplyContextError(""); }}
              disabled={contextCandidates.length === 0}
            >
              Preview Project Context
            </button>
          </div>
        </div>
      ) : integrationPreview ? (
        <div className="project-import-preview">
          <div className="project-import-preview-header">
            <div>
              <h3>Project Context Integration Preview</h3>
              <p>Review the merged context before saving it to your project.</p>
            </div>
            <button
              type="button"
              className="project-import-secondary-button"
              onClick={() => setIntegrationPreview(false)}
              disabled={isApplyingContext}
            >
              Back to Review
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
                Replace the existing Project Objective with the confirmed imported objective
              </label>
            </div>
          )}

          <section className="project-import-preview-source">
            <h4>Project Objective</h4>
            <pre>{contextDraft.objective || "(Empty)"}</pre>
          </section>

          <section className="project-import-preview-source">
            <h4>Project Background</h4>
            <pre>{contextDraft.background || "(Empty)"}</pre>
          </section>

          <section className="project-import-preview-source">
            <h4>Project Instructions</h4>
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
              Cancel
            </button>
            <button
              type="button"
              className="project-import-primary-button"
              onClick={() => void handleApplyContext()}
              disabled={isApplyingContext}
            >
              {isApplyingContext ? "Applying..." : "Apply to Project Context"}
            </button>
          </div>
        </div>
      ) : (
        <div className="project-import-preview">
          <div className="project-import-preview-header">
            <div>
              <h3>Import Preview</h3>
              <p>Review your source before continuing.</p>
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
              <span className="project-import-label">Source</span>
              <strong>{sourceName.trim() || "Untitled Import"}</strong>
            </div>

            <div>
              <span className="project-import-label">Content</span>
              <strong>
                {wordCount.toLocaleString()} words ·{" "}
                {sourceContent.length.toLocaleString()} characters
              </strong>
            </div>
          </div>

          <div className="project-import-preview-content">
            {sourceContent.trim() && (
              <section className="project-import-preview-source">
                <h4>Pasted Content</h4>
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
              Back to Edit
            </button>

            <button
              type="button"
              className="project-import-primary-button"
              onClick={handleExtractContext}
            >
              Extract Context
            </button>
          </div>
        </div>
      )}
    </section>
  );
}









