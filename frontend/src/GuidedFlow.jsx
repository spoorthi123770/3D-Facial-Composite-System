import { useMemo, useState } from "react";
import RiddleActivity from "./RiddleActivity.jsx";

const STEPS = [
  { id: 1, key: "mode", label: "MODE" },
  { id: 2, key: "prepare", label: "PREPARE" },
  { id: 3, key: "recall", label: "RECALL" },
  { id: 4, key: "describe", label: "DESCRIBE" },
  { id: 5, key: "review", label: "REVIEW" },
  { id: 6, key: "composite", label: "COMPOSITE" },
  { id: 7, key: "summary", label: "SUMMARY" },
];

const PREPARATION_MODES = [
  {
    id: "direct",
    title: "Direct Description",
    description:
      "Proceed directly to the free-recall stage with no preliminary activity.",
    cta: "Select Mode A",
    icon: "doc",
  },
  {
    id: "riddle",
    title: "Riddle Activity",
    description:
      "Complete a simple, non-stressful riddle before describing the face. The riddle can be skipped.",
    cta: "Select Mode B",
    icon: "puzzle",
  },
  {
    id: "relaxation",
    title: "Relaxation & Preparation",
    description:
      "A short optional breathing exercise to help you feel comfortable before starting. Can be skipped.",
    cta: "Select Mode C",
    icon: "leaf",
  },
];

const GROUP_ORDER = [
  { id: "skin", title: "Skin Tone" },
  { id: "hair", title: "Hair" },
  { id: "face_shape", title: "Face Shape & Jaw" },
  { id: "eyes", title: "Eyes" },
  { id: "eyebrows", title: "Eyebrows" },
  { id: "nose", title: "Nose" },
  { id: "lips", title: "Lips" },
];

function ModeIcon({ kind }) {
  if (kind === "doc") {
    return (
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <path d="M14 2v6h6" />
        <path d="M8 13h8" />
        <path d="M8 17h5" />
      </svg>
    );
  }
  if (kind === "puzzle") {
    return (
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M19.439 7.85c0-1.08-.88-1.96-1.96-1.96h-2.15c-.24 0-.44-.2-.44-.44v-.91a2.14 2.14 0 1 0-4.28 0v.91c0 .24-.2.44-.44.44H7.92c-1.08 0-1.96.88-1.96 1.96v2.25c0 .24-.2.44-.44.44h-.91a2.14 2.14 0 1 0 0 4.28h.91c.24 0 .44.2.44.44v2.15c0 1.08.88 1.96 1.96 1.96h2.25c.24 0 .44.2.44.44v.91a2.14 2.14 0 1 0 4.28 0v-.91c0-.24.2-.44.44-.44h2.15c1.08 0 1.96-.88 1.96-1.96v-2.15c0-.24.2-.44.44-.44h.91a2.14 2.14 0 1 0 0-4.28h-.91c-.24 0-.44-.2-.44-.44Z" />
      </svg>
    );
  }
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
      <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
    </svg>
  );
}

function formatLabel(value) {
  return String(value || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export default function GuidedFlow({
  recallText,
  onRecallTextChange,
  wordCount,
  schema,
  attributes,
  extractedKeys,
  hasExtracted,
  isExtracting,
  extractError,
  onExtract,
  onAttributeChange,
  certainty,
  onCertaintyChange,
  certaintyLevels,
  connectionState,
  blenderAvailable,
  isRendering,
  renderElapsedSec,
  renderError,
  preview,
  onGeneratePreview,
  onCancelRender,
  onResetSession,
}) {
  const [step, setStep] = useState(1);
  const [prepMode, setPrepMode] = useState(null);

  const canExtract = connectionState === "connected" && !isExtracting;
  const canRender =
    connectionState === "connected" &&
    blenderAvailable !== false &&
    !isRendering;

  const groupedSchema = useMemo(
    () =>
      GROUP_ORDER.map((group) => ({
        ...group,
        fields: schema.filter((item) => item.group === group.id),
      })).filter((group) => group.fields.length > 0),
    [schema]
  );

  const specifiedAttributes = useMemo(
    () =>
      schema
        .map((item) => ({
          ...item,
          entry: attributes[item.key],
        }))
        .filter(
          (item) =>
            item.entry &&
            item.entry.value &&
            item.entry.value !== "unspecified"
        ),
    [schema, attributes]
  );

  function handleSelectMode(modeId) {
    setPrepMode(modeId);
    if (modeId === "direct") {
      setStep(3);
    } else {
      setStep(2);
    }
  }

  function handleGenerateComposite() {
    setStep(6);
    onGeneratePreview();
  }

  function handleStartNewSession() {
    setPrepMode(null);
    setStep(1);
    onResetSession();
  }

  return (
    <div className="guided-shell">
      {/* 7-Step Horizontal Progress Stepper */}
      <div className="stepper-bar" role="navigation" aria-label="Research workflow steps">
        {STEPS.map((item, idx) => {
          const isCurrent = step === item.id;
          const isCompleted = step > item.id;
          const isPrepareSkipped = item.id === 2 && prepMode === "direct";
          return (
            <div key={item.id} className="stepper-item-wrap">
              <button
                type="button"
                className={`stepper-node${isCurrent ? " is-current" : ""}${
                  isCompleted ? " is-done" : ""
                }${isPrepareSkipped ? " is-skipped" : ""}`}
                onClick={() => {
                  if (item.id === 2 && prepMode === "direct") return;
                  if (item.id <= step || (item.id === 6 && preview)) {
                    setStep(item.id);
                  }
                }}
              >
                <span className="stepper-circle">{item.id}</span>
                <span className="stepper-label">{item.label}</span>
              </button>
              {idx < STEPS.length - 1 && (
                <div
                  className={`stepper-line${isCompleted ? " is-done" : ""}`}
                  aria-hidden="true"
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Step 1: Select Preparation Mode */}
      {step === 1 && (
        <div className="mode-stage">
          <div className="mode-stage-header">
            <h2 className="mode-stage-title">Select Preparation Mode</h2>
            <p className="mode-stage-subtitle">
              Choose how the participant will prepare before describing the face.
            </p>
          </div>

          <div className="mode-cards-grid">
            {PREPARATION_MODES.map((m) => (
              <div
                key={m.id}
                className={`mode-card${prepMode === m.id ? " is-selected" : ""}`}
              >
                <div className={`mode-icon is-${m.icon}`}>
                  <ModeIcon kind={m.icon} />
                </div>
                <h3 className="mode-card-title">{m.title}</h3>
                <p className="mode-card-desc">{m.description}</p>
                <button
                  type="button"
                  className="primary-btn mode-card-btn"
                  onClick={() => handleSelectMode(m.id)}
                >
                  {m.cta}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Step 2: Prepare (Riddle Activity or Relaxation) */}
      {step === 2 && (
        <RiddleActivity
          initialMode={prepMode === "relaxation" ? "breathing" : "riddle"}
          continueLabel="Continue to Recall →"
          onContinue={() => setStep(3)}
        />
      )}

      {/* Step 3: Recall (Free-Text Description + Extract Features) */}
      {step === 3 && (
        <div className="page-stack">
          <div className="section-card">
            <div className="section-header-row">
              <div>
                <h2 className="section-title">Step 3 — Free Recall</h2>
                <p className="section-subtitle">
                  Describe the face you remember in your own words, then run
                  Extract Features before reviewing structured attributes.
                </p>
              </div>
              <span className="extract-summary-pill">
                Mode: {prepMode ? formatLabel(prepMode) : "Direct"}
              </span>
            </div>

            <label className="field-label" htmlFor="guided-recall-text">
              Your Description
            </label>
            <textarea
              id="guided-recall-text"
              className="text-area"
              rows={6}
              value={recallText}
              onChange={(event) => onRecallTextChange(event.target.value)}
              placeholder="Example: A 25-year-old woman with medium-brown skin, long black hair, an oval face, thin eyebrows, and full lips."
            />
            <div className="field-footer">
              <span className="field-hint">
                Unmentioned features stay unspecified and are never invented.
              </span>
              <span className="slider-value">{wordCount} words</span>
            </div>

            {extractError && (
              <div className="error-banner" role="alert">
                <strong className="error-title">Extraction failed</strong>
                <p className="error-message">{extractError}</p>
              </div>
            )}

            {hasExtracted && (
              <div className="attr-group-card">
                <div className="attr-group-header">
                  <h3 className="attr-group-title">Extracted Attributes</h3>
                  <span className="extract-summary-pill">
                    {extractedKeys.length} matched
                  </span>
                </div>
                {specifiedAttributes.length === 0 ? (
                  <p className="field-hint">
                    No specific facial attributes matched. You can select them
                    manually on the next step.
                  </p>
                ) : (
                  <div className="certainty-legend">
                    {specifiedAttributes.map((item) => (
                      <span key={item.key} className="extract-summary-pill">
                        {item.label}: {formatLabel(item.entry.value)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="button-row">
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setStep(prepMode === "direct" ? 1 : 2)}
              >
                ← Back
              </button>
              <button
                type="button"
                className="secondary-btn"
                disabled={!canExtract || !recallText.trim()}
                onClick={onExtract}
              >
                {isExtracting ? "Extracting…" : "Extract Features"}
              </button>
              {hasExtracted && (
                <span className="extract-summary-pill">
                  Extracted {extractedKeys.length} features
                </span>
              )}
              <button
                type="button"
                className="primary-btn"
                onClick={() => setStep(4)}
              >
                Continue to Describe →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Step 4: Describe (Editable Structured Attributes + Per-Feature Certainty) */}
      {step === 4 && (
        <div className="page-stack">
          <div className="section-card">
            <div className="section-header-row">
              <div>
                <h2 className="section-title">
                  Step 4 — Structured Attributes &amp; Certainty
                </h2>
                <p className="section-subtitle">
                  Edit extracted attributes and rate how certain you are about
                  each feature.
                </p>
              </div>
            </div>

            <div className="attr-groups">
              {groupedSchema.map((group) => (
                <div key={group.id} className="attr-group-card">
                  <div className="attr-group-header">
                    <h3 className="attr-group-title">{group.title}</h3>
                  </div>

                  <div className="attr-fields-grid">
                    {group.fields.map((field) => {
                      const entry = attributes[field.key] || {
                        value: field.default || "unspecified",
                        source: field.default ? "default" : "unspecified",
                        matched_phrase: "",
                      };
                      return (
                        <div
                          key={field.key}
                          className={`attr-field${
                            entry.source === "nlp_extracted" ? " is-extracted" : ""
                          }`}
                        >
                          <div className="attr-field-top">
                            <label
                              htmlFor={`guided-attr-${field.key}`}
                              className="attr-field-label"
                            >
                              {field.label}
                            </label>
                            <span
                              className={`status-tag ${
                                field.supported_in_render ? "is-live" : "is-pending"
                              }`}
                            >
                              {field.supported_in_render
                                ? "Live in Blender"
                                : "Render pending"}
                            </span>
                          </div>

                          <select
                            id={`guided-attr-${field.key}`}
                            className="select-input attr-select"
                            value={entry.value}
                            onChange={(event) =>
                              onAttributeChange(field.key, event.target.value)
                            }
                          >
                            {field.options.map((opt) => (
                              <option key={opt} value={opt}>
                                {formatLabel(opt)}
                              </option>
                            ))}
                          </select>

                          <select
                            aria-label={`${field.label} certainty`}
                            className="select-input attr-select"
                            value={certainty[field.key] || "not_remembered"}
                            onChange={(event) =>
                              onCertaintyChange(field.key, event.target.value)
                            }
                          >
                            {certaintyLevels.map((lvl) => (
                              <option key={lvl.key} value={lvl.key}>
                                {lvl.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="button-row">
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setStep(3)}
              >
                ← Back to Recall
              </button>
              <button
                type="button"
                className="primary-btn"
                onClick={() => setStep(5)}
              >
                Continue to Review →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Step 5: Review */}
      {step === 5 && (
        <div className="page-stack">
          <div className="section-card">
            <h2 className="section-title">Step 5 — Review Selections</h2>
            <p className="section-subtitle">
              Confirm your selected features before generating the 3D composite in
              Blender 4.2.
            </p>

            {specifiedAttributes.length === 0 ? (
              <div className="inline-empty">
                No attributes specified yet — Blender will render the default
                neutral head.
              </div>
            ) : (
              <div className="settings-list">
                {specifiedAttributes.map((item) => (
                  <div key={item.key} className="settings-row">
                    <div>
                      <div className="slider-label">{item.label}</div>
                      <div className="field-hint">
                        {item.supported_in_render
                          ? "Live in Blender"
                          : "Recorded (not yet wired in Blender)"}
                      </div>
                    </div>
                    <div className="button-row">
                      <span className="extract-summary-pill">
                        {formatLabel(item.entry.value)}
                      </span>
                      <span className="env-value">
                        {formatLabel(certainty[item.key] || "not_remembered")}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {connectionState === "connected" && blenderAvailable === false && (
              <div className="pending-note" role="status">
                <strong className="pending-note-title">
                  3D preview unavailable on this backend
                </strong>
                <p className="pending-note-body">
                  Blender 4.2 is not installed on this server (blender_available:
                  false). Feature extraction and attribute review work normally,
                  while 3D rendering requires running locally with Blender 4.2.
                </p>
              </div>
            )}

            <div className="button-row">
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setStep(4)}
              >
                ← Edit Attributes
              </button>
              <button
                type="button"
                className="primary-btn"
                disabled={!canRender}
                onClick={handleGenerateComposite}
              >
                {isRendering ? "Rendering…" : "Generate Composite →"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Step 6: Composite */}
      {step === 6 && (
        <div className="page-stack">
          <section
            className="preview-panel"
            aria-label="Guided composite preview"
            aria-busy={isRendering}
          >
            <div className="preview-grid" aria-hidden="true" />
            <div className="preview-header">
              <span className="preview-label">Step 6 — 3D Composite</span>
              <span className="preview-meta">
                {isRendering
                  ? `Rendering… (${renderElapsedSec}s)`
                  : preview
                    ? `${preview.renderSeconds}s`
                    : "Ready"}
              </span>
            </div>

            {preview ? (
              <div
                className={`preview-image-frame${isRendering ? " is-dimmed" : ""}`}
              >
                <img
                  src={preview.url}
                  alt="Generated 3D facial composite"
                  className="preview-image"
                />
              </div>
            ) : (
              !isRendering && (
                <div className="empty-state">
                  <h2 className="empty-title">No composite generated yet.</h2>
                  <p className="empty-description">
                    Click Generate Composite below to render with Blender 4.2.
                  </p>
                </div>
              )
            )}

            {isRendering && (
              <div className="render-overlay" role="status" aria-live="polite">
                <div className="render-spinner" aria-hidden="true" />
                <p className="render-overlay-title">
                  Rendering composite in Blender… ({renderElapsedSec}s)
                </p>
                <p className="render-overlay-subtitle">
                  Cycles CPU render with fitted eyes, eyelashes, and hair.
                </p>
                <button
                  type="button"
                  className="secondary-btn"
                  style={{ marginTop: "14px" }}
                  onClick={onCancelRender}
                >
                  Cancel
                </button>
              </div>
            )}
          </section>

          {connectionState === "connected" && blenderAvailable === false && (
            <div className="pending-note" role="status">
              <strong className="pending-note-title">
                3D preview unavailable on this backend
              </strong>
              <p className="pending-note-body">
                Blender 4.2 is not installed on this server (blender_available:
                false). Feature extraction works normally, while 3D rendering
                requires running locally with Blender 4.2.
              </p>
            </div>
          )}

          {renderError && (
            <div className="error-banner" role="alert">
              <strong className="error-title">Render failed</strong>
              <p className="error-message">{renderError}</p>
            </div>
          )}

          <div className="button-row">
            <button
              type="button"
              className="secondary-btn"
              onClick={() => setStep(4)}
            >
              ← Edit Attributes
            </button>
            <button
              type="button"
              className="secondary-btn"
              disabled={!canRender}
              onClick={onGeneratePreview}
            >
              {isRendering ? "Rendering…" : "Regenerate Composite"}
            </button>
            <button
              type="button"
              className="primary-btn"
              disabled={!preview || isRendering}
              onClick={() => setStep(7)}
            >
              Continue to Summary →
            </button>
          </div>
        </div>
      )}

      {/* Step 7: Summary */}
      {step === 7 && (
        <div className="page-stack">
          <div className="section-card">
            <h2 className="section-title">Step 7 — Session Summary</h2>
            <p className="section-subtitle">
              Completed guided composite session.
            </p>

            <div className="metrics-grid">
              <div className="metric-card">
                <span className="metric-label">Preparation Mode</span>
                <span className="metric-value">
                  {prepMode ? formatLabel(prepMode) : "Direct"}
                </span>
              </div>
              <div className="metric-card">
                <span className="metric-label">Recall Words</span>
                <span className="metric-value">{wordCount}</span>
              </div>
              <div className="metric-card">
                <span className="metric-label">Attributes Specified</span>
                <span className="metric-value">{specifiedAttributes.length}</span>
              </div>
              <div className="metric-card">
                <span className="metric-label">Render Time</span>
                <span className="metric-value">
                  {preview ? `${preview.renderSeconds}s` : "—"}
                </span>
              </div>
            </div>

            {preview && (
              <div className="preview-image-frame" style={{ maxWidth: "360px" }}>
                <img
                  src={preview.url}
                  alt="Final facial composite"
                  className="preview-image"
                />
              </div>
            )}

            <div className="button-row">
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setStep(6)}
              >
                ← Back to Composite
              </button>
              <button
                type="button"
                className="primary-btn"
                onClick={handleStartNewSession}
              >
                Start New Session
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
