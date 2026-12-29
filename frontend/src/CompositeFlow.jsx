const GROUP_ORDER = [
  { id: "skin", title: "Skin Tone" },
  { id: "hair", title: "Hair" },
  { id: "face_shape", title: "Face Shape & Jaw" },
  { id: "eyes", title: "Eyes" },
  { id: "eyebrows", title: "Eyebrows" },
  { id: "nose", title: "Nose" },
  { id: "lips", title: "Lips" },
];

const CUE_LABELS = {
  fairly_certain: "Cue: fairly certain",
  somewhat_uncertain: "Cue: somewhat uncertain",
  explicitly_unsure: "Cue: explicitly unsure",
};

function formatOptionLabel(option) {
  return option
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export default function CompositeFlow({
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
  noseWidth,
  jawWidth,
  perceivedGender,
  faceShape,
  faceLength,
  eyebrowThickness,
  skinTone,
  hairStyle,
  hairLength,
  hairColor,
  connectionState,
  blenderAvailable,
  isRendering,
  onGenerateAndPreview,
  onOpenSamples,
  onOpenPreview,
}) {
  const canExtract = connectionState === "connected" && !isExtracting;
  const approxHairSelected = hairStyle === "wavy" || hairStyle === "bun";
  const canRender =
    connectionState === "connected" &&
    blenderAvailable !== false &&
    !isRendering;

  const groupedSchema = GROUP_ORDER.map((group) => ({
    ...group,
    fields: schema.filter((item) => item.group === group.id),
  })).filter((group) => group.fields.length > 0);

  return (
    <div className="page-stack">
      {/* Step 1: Free-text description */}
      <div className="section-card">
        <div className="section-header-row">
          <div>
            <h2 className="section-title">1. Free-Text Description</h2>
            <p className="section-subtitle">
              Enter an eyewitness description, then run rule-based feature
              extraction (ported from the original prototype). Unmentioned
              features remain unspecified.
            </p>
          </div>
          <button
            type="button"
            className="secondary-btn"
            onClick={onOpenSamples}
          >
            Try Sample Descriptions
          </button>
        </div>

        <label className="field-label" htmlFor="recall-textarea">
          Eyewitness Description
        </label>
        <textarea
          id="recall-textarea"
          className="text-area"
          rows={5}
          value={recallText}
          onChange={(event) => onRecallTextChange(event.target.value)}
          placeholder="Example: He had a square face, a broad jaw, a wide nose, full lips, wide-set eyes, and straight eyebrows."
        />
        <div className="field-footer">
          <span className="field-hint">
            Blender renders Skin Tone, Hair (short, medium, long, curly, straight,
            ponytail, bald + color), Face Shape, Face Length, Jaw Width, Nose Width,
            and Eyebrow Thickness live.
          </span>
          <span className="slider-value">{wordCount} words</span>
        </div>

        <div className="button-row">
          <button
            type="button"
            className="primary-btn"
            disabled={!canExtract || !recallText.trim()}
            onClick={onExtract}
          >
            {isExtracting ? "Extracting…" : "Extract Features"}
          </button>
          {hasExtracted && (
            <span className="extract-summary-pill">
              Extracted {extractedKeys.length} attribute
              {extractedKeys.length === 1 ? "" : "s"}
            </span>
          )}
        </div>

        {connectionState === "offline" && (
          <p className="controls-hint">
            Backend is currently offline. Wait for the health check to connect
            to enable feature extraction.
          </p>
        )}

        {extractError && (
          <div className="error-banner" role="alert">
            <strong className="error-title">Extraction failed</strong>
            <p className="error-message">{extractError}</p>
          </div>
        )}
      </div>

      {/* Step 2: Editable structured attributes */}
      <div className="section-card">
        <div className="section-header-row">
          <div>
            <h2 className="section-title">2. Editable Structured Attributes</h2>
            <p className="section-subtitle">
              Review and edit extracted values. Only fields marked{" "}
              <strong>Live in Blender</strong> currently affect the 3D render.
            </p>
          </div>
        </div>

        {groupedSchema.length === 0 ? (
          <div className="inline-empty">
            {connectionState === "connected"
              ? "Click Extract Features above to load the attribute schema."
              : "Connect to the backend to load the attribute schema."}
          </div>
        ) : (
          <div className="attr-groups">
            {groupedSchema.map((group) => (
              <div key={group.id} className="attr-group-card">
                <div className="attr-group-header">
                  <h3 className="attr-group-title">{group.title}</h3>
                  {group.id === "hair" && approxHairSelected && (
                    <span className="status-tag is-pending">
                      Using closest installed mesh for {hairStyle}
                    </span>
                  )}
                </div>

                <div className="attr-fields-grid">
                  {group.fields.map((field) => {
                    const entry = attributes[field.key] || {
                      value: field.default || "unspecified",
                      source: field.default ? "default" : "unspecified",
                      matched_phrase: "",
                      suggested_uncertainty_cue: null,
                    };
                    const isExtracted = entry.source === "nlp_extracted";
                    const isApproxChoice =
                      Array.isArray(field.unsupported_render_options) &&
                      field.unsupported_render_options.includes(entry.value);
                    const tagClass = isApproxChoice
                      ? "is-pending"
                      : field.supported_in_render
                        ? "is-live"
                        : field.supported_in_extractor
                          ? "is-pending"
                          : "is-manual";
                    const tagText = isApproxChoice
                      ? "Closest match"
                      : field.supported_in_render
                        ? "Live in Blender"
                        : field.supported_in_extractor
                          ? "Render pending"
                          : "Manual only";

                    return (
                      <div
                        key={field.key}
                        className={`attr-field${isExtracted ? " is-extracted" : ""}`}
                      >
                        <div className="attr-field-top">
                          <label
                            htmlFor={`attr-${field.key}`}
                            className="attr-field-label"
                          >
                            {field.label}
                          </label>
                          <span className={`status-tag ${tagClass}`}>
                            {tagText}
                          </span>
                        </div>

                        <select
                          id={`attr-${field.key}`}
                          className="select-input attr-select"
                          value={entry.value}
                          onChange={(event) =>
                            onAttributeChange(field.key, event.target.value)
                          }
                        >
                          {field.options.map((option) => (
                            <option key={option} value={option}>
                              {formatOptionLabel(option)}
                            </option>
                          ))}
                        </select>

                        {entry.matched_phrase && (
                          <span className="attr-meta">
                            Matched: &ldquo;{entry.matched_phrase}&rdquo;
                          </span>
                        )}
                        {entry.suggested_uncertainty_cue &&
                          CUE_LABELS[entry.suggested_uncertainty_cue] && (
                            <span className="attr-cue">
                              {CUE_LABELS[entry.suggested_uncertainty_cue]}
                            </span>
                          )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {approxHairSelected && (
          <p className="controls-hint">
            Note: No exact &ldquo;{hairStyle}&rdquo; MPFB mesh is installed;
            Blender will use the closest installed hair mesh
            {hairStyle === "wavy" ? " by length" : " (Ponytail01)"}.
          </p>
        )}

        {!approxHairSelected &&
          hairStyle === "unspecified" &&
          hairLength === "unspecified" &&
          hairColor === "unspecified" && (
            <p className="controls-hint">
              No hair selected — the preview will render without hair unless you
              choose a Hair Style, Hair Length, or Hair Color above.
            </p>
          )}

        {connectionState === "connected" && blenderAvailable === false && (
          <div className="pending-note" role="status">
            <strong className="pending-note-title">
              3D preview unavailable on this backend
            </strong>
            <p className="pending-note-body">
              Blender 4.2 is not installed on this server (blender_available:
              false). Feature extraction and attribute editing work normally,
              while 3D rendering requires running locally with Blender 4.2.
            </p>
          </div>
        )}

        <div className="render-handoff-row">
          <div className="render-handoff-meta">
            <span>
              Mapped Blender inputs:{" "}
              <strong>Gender {formatOptionLabel(perceivedGender)}</strong> ·{" "}
              <strong>Skin {formatOptionLabel(skinTone)}</strong> ·{" "}
              <strong>Hair {formatOptionLabel(hairStyle !== "unspecified" ? hairStyle : hairLength)}</strong>
              {hairColor !== "unspecified" ? ` (${formatOptionLabel(hairColor)})` : ""} ·{" "}
              <strong>Face {formatOptionLabel(faceShape)}</strong> ·{" "}
              <strong>Length {formatOptionLabel(faceLength)}</strong> ·{" "}
              <strong>Nose {noseWidth.toFixed(2)}</strong> ·{" "}
              <strong>Jaw {jawWidth.toFixed(2)}</strong> ·{" "}
              <strong>Brows {formatOptionLabel(eyebrowThickness)}</strong>
            </span>
          </div>
          <div className="button-row">
            <button
              type="button"
              className="secondary-btn"
              onClick={onOpenPreview}
            >
              Open Preview
            </button>
            <button
              type="button"
              className="primary-btn"
              disabled={!canRender}
              onClick={onGenerateAndPreview}
            >
              {isRendering ? "Rendering…" : "Generate Preview"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
