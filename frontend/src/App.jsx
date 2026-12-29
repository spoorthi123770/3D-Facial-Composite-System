import { useEffect, useMemo, useRef, useState } from "react";
import CompositeFlow from "./CompositeFlow.jsx";
import GuidedFlow from "./GuidedFlow.jsx";
import RiddleActivity from "./RiddleActivity.jsx";
import SampleTests from "./SampleTests.jsx";

const PRODUCTION_API_URL = "https://facial-composite-blender.onrender.com";

function resolveApiBaseUrl() {
  const envUrl = import.meta.env.VITE_API_URL;
  if (
    envUrl &&
    envUrl.trim() &&
    !envUrl.includes("facial-composite-backend-wato.onrender.com")
  ) {
    return envUrl.trim().replace(/\/$/, "");
  }
  if (
    typeof window !== "undefined" &&
    window.location.hostname !== "localhost" &&
    window.location.hostname !== "127.0.0.1"
  ) {
    return PRODUCTION_API_URL;
  }
  return "http://127.0.0.1:8000";
}

const API_BASE_URL = resolveApiBaseUrl();

const HEALTH_POLL_INTERVAL_MS = 10000;
const HEALTH_TIMEOUT_MS = 4000;
const PREVIEW_TIMEOUT_MS = 120000;

const STATUS_LABELS = {
  connecting: "Connecting",
  connected: "Connected",
  offline: "Offline",
};

const CERTAINTY_LEVELS = [
  { key: "fairly_certain", label: "Fairly Certain", className: "is-green" },
  { key: "somewhat_uncertain", label: "Somewhat Uncertain", className: "is-yellow" },
  { key: "explicitly_unsure", label: "Explicitly Unsure", className: "is-orange" },
  { key: "not_remembered", label: "Not Remembered", className: "is-muted" },
];

const NAV_ITEMS = [
  { id: "dashboard", label: "Dashboard", subtitle: "Studio status and current session summary" },
  { id: "research-mode", label: "Research Mode", subtitle: "7-step guided workflow (Mode → Prepare → Recall → Describe → Review → Composite → Summary)" },
  { id: "riddle", label: "Riddle Activity", subtitle: "Optional mental warm-up from the original prototype" },
  { id: "new-composite", label: "New Composite", subtitle: "Description → Extract Features → Editable Attributes → Preview" },
  { id: "samples", label: "Sample Tests", subtitle: "Try realistic descriptions with the live extractor" },
  { id: "uncertainty", label: "Uncertainty", subtitle: "Per-feature recall certainty ratings" },
  { id: "preview", label: "Preview", subtitle: "3D facial composite preview environment" },
  { id: "saved", label: "Saved", subtitle: "Previews rendered during this session" },
  { id: "settings", label: "Settings", subtitle: "Active backend and Blender environment" },
];

// Honest mapping to render_poc.py morph range [-1.0, 1.0].
function mapOptionToRenderValue(option) {
  if (option === "wide") return 1.0;
  if (option === "narrow") return -1.0;
  return 0.0;
}

const GENDER_OPTIONS = [
  { value: "unspecified", label: "Neutral / Unspecified" },
  { value: "feminine", label: "Feminine (Woman)" },
  { value: "androgynous", label: "Androgynous" },
  { value: "masculine", label: "Masculine (Man)" },
];

const FACE_SHAPE_OPTIONS = [
  { value: "unspecified", label: "Default" },
  { value: "oval", label: "Oval" },
  { value: "round", label: "Round" },
  { value: "square", label: "Square" },
  { value: "rectangular", label: "Rectangular" },
  { value: "triangular", label: "Triangular" },
  { value: "heart_inverted", label: "Heart / Inverted" },
  { value: "diamond", label: "Diamond" },
];

const FACE_LENGTH_OPTIONS = [
  { value: "unspecified", label: "Default" },
  { value: "short", label: "Short" },
  { value: "average", label: "Average" },
  { value: "long", label: "Long" },
];

const EYEBROW_THICKNESS_OPTIONS = [
  { value: "unspecified", label: "None" },
  { value: "thin", label: "Thin" },
  { value: "average", label: "Average" },
  { value: "thick", label: "Thick" },
];

const SKIN_TONE_OPTIONS = [
  { value: "light", label: "Light" },
  { value: "medium", label: "Medium (Default)" },
  { value: "tan", label: "Tan" },
  { value: "deep", label: "Deep" },
];

const HAIR_STYLE_OPTIONS = [
  { value: "unspecified", label: "Default (Short)" },
  { value: "short", label: "Short" },
  { value: "medium", label: "Medium (Bob)" },
  { value: "long", label: "Long" },
  { value: "curly", label: "Curly" },
  { value: "straight", label: "Straight" },
  { value: "braided", label: "Braided" },
  { value: "ponytail", label: "Ponytail" },
  { value: "bald", label: "Bald" },
  { value: "wavy", label: "Wavy (Closest by length)" },
  { value: "bun", label: "Bun (Closest updo)" },
];

const HAIR_LENGTH_OPTIONS = [
  { value: "unspecified", label: "Unspecified" },
  { value: "short", label: "Short" },
  { value: "medium", label: "Medium" },
  { value: "long", label: "Long" },
  { value: "bald", label: "Bald" },
];

const HAIR_COLOR_OPTIONS = [
  { value: "unspecified", label: "Default" },
  { value: "black", label: "Black" },
  { value: "dark_brown", label: "Dark Brown" },
  { value: "brown", label: "Brown" },
  { value: "blonde", label: "Blonde" },
  { value: "red", label: "Red" },
  { value: "grey", label: "Grey" },
];

function BrandMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3c-4.2 0-7 3.2-7 7.6 0 4.6 2.8 9.2 7 10.4 4.2-1.2 7-5.8 7-10.4C19 6.2 16.2 3 12 3Z" />
      <path d="M8.5 11.2h2" />
      <path d="M13.5 11.2h2" />
      <path d="M12 11.2v3.3" />
      <path d="M9.8 16.6c.7.5 1.4.7 2.2.7s1.5-.2 2.2-.7" />
    </svg>
  );
}

function NavIcon({ id }) {
  switch (id) {
    case "dashboard":
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
        </svg>
      );
    case "research-mode":
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 6h16" />
          <path d="M4 12h10" />
          <path d="M4 18h6" />
          <circle cx="18" cy="15" r="3" />
        </svg>
      );
    case "riddle":
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M9.5 9.3a2.6 2.6 0 0 1 5 .8c0 1.6-2.5 2-2.5 3.6" />
          <circle cx="12" cy="17.2" r="0.6" fill="currentColor" stroke="none" />
        </svg>
      );
    case "new-composite":
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 5v14" />
          <path d="M5 12h14" />
        </svg>
      );
    case "samples":
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <path d="M14 2v6h6" />
          <path d="M8 13h8" />
          <path d="M8 17h5" />
        </svg>
      );
    case "uncertainty":
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 19h16" />
          <path d="M7 15v-4" />
          <path d="M12 15V7" />
          <path d="M17 15v-6" />
        </svg>
      );
    case "saved":
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
        </svg>
      );
    case "settings":
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
        </svg>
      );
    default:
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" />
          <path d="m12 12 8-4.5" />
          <path d="M12 12v9" />
          <path d="M12 12 4 7.5" />
        </svg>
      );
  }
}

function ViewportPlaceholderIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3.5c-3.8 0-6.2 2.9-6.2 6.8 0 4.2 2.4 8.3 6.2 9.4 3.8-1.1 6.2-5.2 6.2-9.4 0-3.9-2.4-6.8-6.2-6.8Z" />
      <path d="M6.3 9.5h11.4" strokeOpacity="0.45" />
      <path d="M12 3.5v16.2" strokeOpacity="0.45" />
      <circle cx="9.4" cy="11.2" r="0.7" fill="currentColor" stroke="none" />
      <circle cx="14.6" cy="11.2" r="0.7" fill="currentColor" stroke="none" />
    </svg>
  );
}

export default function App() {
  const [activePage, setActivePage] = useState("preview");

  const [connectionState, setConnectionState] = useState("connecting");
  const [blenderAvailable, setBlenderAvailable] = useState(null);

  const [schema, setSchema] = useState([]);
  const [attributes, setAttributes] = useState({});
  const [extractedKeys, setExtractedKeys] = useState([]);
  const [hasExtracted, setHasExtracted] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState("");

  const [noseWidth, setNoseWidth] = useState(0);
  const [jawWidth, setJawWidth] = useState(0);
  const [perceivedGender, setPerceivedGender] = useState("unspecified");
  const [faceShape, setFaceShape] = useState("unspecified");
  const [faceLength, setFaceLength] = useState("unspecified");
  const [eyebrowThickness, setEyebrowThickness] = useState("unspecified");
  const [skinTone, setSkinTone] = useState("medium");
  const [hairStyle, setHairStyle] = useState("short");
  const [hairLength, setHairLength] = useState("unspecified");
  const [hairColor, setHairColor] = useState("dark_brown");
  const [recallText, setRecallText] = useState("");
  const [certainty, setCertainty] = useState({
    nose_width: "fairly_certain",
    jaw_width: "somewhat_uncertain",
  });

  const [isRendering, setIsRendering] = useState(false);
  const [renderElapsedSec, setRenderElapsedSec] = useState(0);
  const [renderError, setRenderError] = useState("");
  const [preview, setPreview] = useState(null);
  const [sessionRenders, setSessionRenders] = useState([]);
  const [savedComposites, setSavedComposites] = useState([]);
  const [isLoadingSaved, setIsLoadingSaved] = useState(false);
  const [savedError, setSavedError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState({ type: "", message: "" });
  const [deletingId, setDeletingId] = useState("");
  const renderAbortRef = useRef(null);

  useEffect(() => {
    let isMounted = true;
    let activeController = null;

    async function checkHealth() {
      if (activeController) {
        activeController.abort();
      }
      const controller = new AbortController();
      activeController = controller;
      const timeoutId = window.setTimeout(
        () => controller.abort(),
        HEALTH_TIMEOUT_MS
      );

      try {
        const response = await fetch(`${API_BASE_URL}/health`, {
          method: "GET",
          headers: { Accept: "application/json" },
          signal: controller.signal,
          cache: "no-store",
        });

        if (!response.ok) {
          throw new Error(`Health check returned ${response.status}`);
        }

        const data = await response.json();
        if (!isMounted) return;

        if (data && data.status === "ok") {
          setConnectionState("connected");
          setBlenderAvailable(
            typeof data.blender_available === "boolean"
              ? data.blender_available
              : null
          );
        } else {
          setConnectionState("offline");
          setBlenderAvailable(null);
        }
      } catch {
        if (!isMounted) return;
        setConnectionState("offline");
        setBlenderAvailable(null);
      } finally {
        window.clearTimeout(timeoutId);
      }
    }

    checkHealth();
    const intervalId = window.setInterval(checkHealth, HEALTH_POLL_INTERVAL_MS);

    return () => {
      isMounted = false;
      window.clearInterval(intervalId);
      if (activeController) {
        activeController.abort();
      }
    };
  }, []);

  // Load canonical attribute schema once backend is connected
  useEffect(() => {
    if (connectionState !== "connected" || schema.length > 0) return;
    let cancelled = false;

    async function loadSchema() {
      try {
        const response = await fetch(`${API_BASE_URL}/api/schema`, {
          headers: { Accept: "application/json" },
          cache: "no-store",
        });
        if (!response.ok) return;
        const data = await response.json();
        if (cancelled || !Array.isArray(data.schema)) return;
        setSchema(data.schema);
        setAttributes((prev) => {
          if (Object.keys(prev).length > 0) return prev;
          const initial = {};
          data.schema.forEach((item) => {
            initial[item.key] = {
              key: item.key,
              value: item.default || "unspecified",
              source: item.default ? "default" : "unspecified",
              matched_phrase: "",
              suggested_uncertainty_cue: null,
            };
          });
          return initial;
        });
      } catch {
        // Keep empty schema silently; /health status already reflects connectivity.
      }
    }

    loadSchema();
    return () => {
      cancelled = true;
    };
  }, [connectionState, schema.length]);

  async function handleExtractFeatures() {
    if (isExtracting || !recallText.trim()) return;
    setIsExtracting(true);
    setExtractError("");

    try {
      const response = await fetch(`${API_BASE_URL}/api/extract`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ description: recallText }),
      });

      let data = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }

      if (!response.ok) {
        const message =
          data && typeof data.detail === "string"
            ? data.detail
            : `Extraction failed with status ${response.status}.`;
        throw new Error(message);
      }

      if (Array.isArray(data.schema)) {
        setSchema(data.schema);
      }
      if (data.attributes && typeof data.attributes === "object") {
        const normalized = {};
        Object.entries(data.attributes).forEach(([key, raw]) => {
          if (raw && typeof raw === "object") {
            normalized[key] = {
              key,
              value: raw.value || "unspecified",
              source: raw.source || "unspecified",
              matched_phrase: raw.matched_phrase || "",
              suggested_uncertainty_cue: raw.suggested_uncertainty_cue || null,
            };
          } else {
            normalized[key] = {
              key,
              value: typeof raw === "string" && raw ? raw : "unspecified",
              source: typeof raw === "string" && raw && raw !== "unspecified" ? "nlp_extracted" : "unspecified",
              matched_phrase: "",
              suggested_uncertainty_cue: null,
            };
          }
        });
        setAttributes(normalized);
        setNoseWidth(
          normalized.nose_width
            ? mapOptionToRenderValue(normalized.nose_width.value)
            : 0.0
        );
        setJawWidth(
          normalized.jaw_width
            ? mapOptionToRenderValue(normalized.jaw_width.value)
            : 0.0
        );
        setPerceivedGender(normalized.perceived_gender?.value || "unspecified");
        setFaceShape(normalized.face_shape?.value || "unspecified");
        setFaceLength(normalized.face_length?.value || "unspecified");
        setEyebrowThickness(
          normalized.eyebrow_thickness?.value || "unspecified"
        );
        setSkinTone(normalized.skin_tone?.value || "medium");
        const extractedHairStyle = normalized.hair_style?.value || "unspecified";
        const extractedHairLength = normalized.hair_length?.value || "unspecified";
        const extractedHairColor = normalized.hair_color?.value || "unspecified";
        const isExplicitlyBald =
          extractedHairStyle === "bald" || extractedHairLength === "bald";

        setHairStyle(
          isExplicitlyBald
            ? "bald"
            : extractedHairStyle !== "unspecified"
              ? extractedHairStyle
              : extractedHairLength !== "unspecified"
                ? extractedHairLength
                : "short"
        );
        setHairLength(
          isExplicitlyBald
            ? "bald"
            : extractedHairLength !== "unspecified"
              ? extractedHairLength
              : "unspecified"
        );
        setHairColor(
          extractedHairColor !== "unspecified" ? extractedHairColor : "dark_brown"
        );
      }
      setExtractedKeys(Array.isArray(data.extracted_keys) ? data.extracted_keys : []);
      setHasExtracted(true);
    } catch (err) {
      setExtractError(
        err instanceof Error && err.message
          ? err.message
          : "Could not reach /api/extract on the backend."
      );
    } finally {
      setIsExtracting(false);
    }
  }

  function handleAttributeChange(key, value) {
    setAttributes((prev) => ({
      ...prev,
      [key]: {
        ...(prev[key] || { key, matched_phrase: "", suggested_uncertainty_cue: null }),
        key,
        value,
        source: "user_edited",
      },
    }));
    if (key === "nose_width") {
      setNoseWidth(mapOptionToRenderValue(value));
    } else if (key === "jaw_width") {
      setJawWidth(mapOptionToRenderValue(value));
    } else if (key === "perceived_gender") {
      setPerceivedGender(value);
    } else if (key === "face_shape") {
      setFaceShape(value);
    } else if (key === "face_length") {
      setFaceLength(value);
    } else if (key === "eyebrow_thickness") {
      setEyebrowThickness(value);
    } else if (key === "skin_tone") {
      setSkinTone(value);
    } else if (key === "hair_style") {
      setHairStyle(value);
    } else if (key === "hair_length") {
      setHairLength(value);
    } else if (key === "hair_color") {
      setHairColor(value);
    }
  }

  useEffect(() => {
    if (!isRendering) {
      setRenderElapsedSec(0);
      return;
    }
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      setRenderElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRendering]);

  function handleCancelRender() {
    if (renderAbortRef.current) {
      renderAbortRef.current.abort("user_cancel");
    }
  }

  async function handleGeneratePreview(event) {
    if (event) event.preventDefault();
    if (isRendering) return;

    if (blenderAvailable === false) {
      setIsRendering(false);
      setRenderError(
        "3D preview generation is unavailable on this backend because Blender 4.2 is not installed. Feature extraction (/api/extract) continues to work normally."
      );
      return;
    }

    const controller = new AbortController();
    renderAbortRef.current = controller;
    const timeoutId = window.setTimeout(
      () => controller.abort("timeout"),
      PREVIEW_TIMEOUT_MS
    );

    setIsRendering(true);
    setRenderError("");

    try {
      const response = await fetch(`${API_BASE_URL}/api/preview`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        signal: controller.signal,
        body: JSON.stringify({
          nose_width: noseWidth,
          jaw_width: jawWidth,
          perceived_gender: perceivedGender,
          face_shape: faceShape,
          face_length: faceLength,
          eyebrow_thickness: eyebrowThickness,
          skin_tone: skinTone,
          hair_style: hairStyle,
          hair_length: hairLength,
          hair_color: hairColor,
        }),
      });

      let data = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }

      if (!response.ok) {
        const message =
          data && typeof data.detail === "string"
            ? data.detail
            : `Render request failed with status ${response.status}.`;
        throw new Error(message);
      }

      if (!data || !data.image_url) {
        throw new Error("Backend returned an unexpected response without an image URL.");
      }

      const item = {
        url: `${API_BASE_URL}${data.image_url}`,
        filename: data.filename,
        noseWidth: data.nose_width,
        jawWidth: data.jaw_width,
        perceivedGender: data.perceived_gender || "unspecified",
        faceShape: data.face_shape || "unspecified",
        faceLength: data.face_length || "unspecified",
        eyebrowThickness: data.eyebrow_thickness || "unspecified",
        skinTone: data.skin_tone || "medium",
        hairStyle: data.hair_style || "unspecified",
        hairLength: data.hair_length || "unspecified",
        hairColor: data.hair_color || "unspecified",
        renderSeconds: data.render_seconds,
      };
      setPreview(item);
      setSaveStatus({ type: "", message: "" });
      setSessionRenders((prev) => [item, ...prev]);
    } catch (err) {
      const fallback = "Could not connect to the backend to generate a preview.";
      if (err && err.name === "AbortError") {
        if (controller.signal.reason === "user_cancel") {
          setRenderError("Preview render cancelled.");
        } else {
          setRenderError("Preview render timed out waiting for the backend.");
        }
      } else if (err instanceof TypeError) {
        setRenderError(fallback);
      } else {
        setRenderError(err instanceof Error && err.message ? err.message : fallback);
      }
    } finally {
      window.clearTimeout(timeoutId);
      renderAbortRef.current = null;
      setIsRendering(false);
    }
  }

  async function fetchSavedComposites() {
    setIsLoadingSaved(true);
    setSavedError("");
    try {
      const response = await fetch(`${API_BASE_URL}/api/composites`, {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.detail || `Failed to load saved composites (HTTP ${response.status}).`);
      }
      setSavedComposites(Array.isArray(data.composites) ? data.composites : []);
    } catch (err) {
      setSavedError(
        err instanceof Error && err.message
          ? err.message
          : "Could not load saved composites from the backend."
      );
    } finally {
      setIsLoadingSaved(false);
    }
  }

  useEffect(() => {
    if (connectionState === "connected") {
      fetchSavedComposites();
    }
  }, [connectionState]);

  useEffect(() => {
    if (connectionState === "connected" && activePage === "saved") {
      fetchSavedComposites();
    }
  }, [activePage]);

  async function handleSaveComposite() {
    if (!preview || !preview.filename || isSaving) {
      return;
    }
    if (connectionState !== "connected") {
      setSaveStatus({
        type: "error",
        message: "Backend is not connected. Start or reconnect the backend before saving.",
      });
      return;
    }

    setIsSaving(true);
    setSaveStatus({ type: "", message: "" });

    try {
      const response = await fetch(`${API_BASE_URL}/api/composites`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: preview.filename,
          recall_text: recallText,
          attributes,
          certainty,
          render_params: {
            nose_width: preview.noseWidth ?? noseWidth,
            jaw_width: preview.jawWidth ?? jawWidth,
            perceived_gender: preview.perceivedGender || perceivedGender,
            face_shape: preview.faceShape || faceShape,
            face_length: preview.faceLength || faceLength,
            eyebrow_thickness: preview.eyebrowThickness || eyebrowThickness,
            skin_tone: preview.skinTone || skinTone,
            hair_style: preview.hairStyle || hairStyle,
            hair_length: preview.hairLength || hairLength,
            hair_color: preview.hairColor || hairColor,
            render_seconds: preview.renderSeconds ?? null,
          },
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.detail || `Failed to save composite (HTTP ${response.status}).`);
      }

      setSavedComposites((prev) => [data, ...prev.filter((item) => item.id !== data.id)]);
      setSaveStatus({
        type: "success",
        message: "Composite saved.",
      });
    } catch (err) {
      setSaveStatus({
        type: "error",
        message:
          err instanceof Error && err.message
            ? err.message
            : "Could not save composite to the backend.",
      });
    } finally {
      setIsSaving(false);
    }
  }

  function handleOpenSavedComposite(item) {
    const params = item.render_params || {};
    const savedAttrs = item.attributes || {};
    const nextNose = typeof params.nose_width === "number" ? params.nose_width : 0;
    const nextJaw = typeof params.jaw_width === "number" ? params.jaw_width : 0;
    const nextGender = params.perceived_gender || savedAttrs.perceived_gender || "unspecified";
    const nextFaceShape = params.face_shape || savedAttrs.face_shape || "unspecified";
    const nextFaceLength = params.face_length || savedAttrs.face_length || "unspecified";
    const nextEyebrows = params.eyebrow_thickness || savedAttrs.eyebrow_thickness || "unspecified";
    const nextSkinTone = params.skin_tone || savedAttrs.skin_tone || "medium";
    const nextHairStyle = params.hair_style || savedAttrs.hair_style || "unspecified";
    const nextHairLength = params.hair_length || savedAttrs.hair_length || "unspecified";
    const nextHairColor = params.hair_color || savedAttrs.hair_color || "unspecified";

    setRecallText(item.recall_text || "");
    if (savedAttrs && typeof savedAttrs === "object") {
      setAttributes((prev) => ({ ...prev, ...savedAttrs }));
    }
    if (item.certainty && typeof item.certainty === "object") {
      setCertainty((prev) => ({ ...prev, ...item.certainty }));
    }
    setNoseWidth(nextNose);
    setJawWidth(nextJaw);
    setPerceivedGender(nextGender);
    setFaceShape(nextFaceShape);
    setFaceLength(nextFaceLength);
    setEyebrowThickness(nextEyebrows);
    setSkinTone(nextSkinTone);
    setHairStyle(nextHairStyle);
    setHairLength(nextHairLength);
    setHairColor(nextHairColor);
    setRenderError("");
    setSaveStatus({ type: "", message: "" });
    setPreview({
      url: `${API_BASE_URL}${item.image_url}`,
      filename: item.filename || `${item.id}.png`,
      noseWidth: nextNose,
      jawWidth: nextJaw,
      perceivedGender: nextGender,
      faceShape: nextFaceShape,
      faceLength: nextFaceLength,
      eyebrowThickness: nextEyebrows,
      skinTone: nextSkinTone,
      hairStyle: nextHairStyle,
      hairLength: nextHairLength,
      hairColor: nextHairColor,
      renderSeconds: params.render_seconds ?? "—",
    });
    setActivePage("preview");
  }

  async function handleDeleteComposite(compositeId) {
    if (!compositeId || deletingId) {
      return;
    }
    setDeletingId(compositeId);
    setSavedError("");
    try {
      const response = await fetch(`${API_BASE_URL}/api/composites/${encodeURIComponent(compositeId)}`, {
        method: "DELETE",
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.detail || `Failed to delete composite (HTTP ${response.status}).`);
      }
      setSavedComposites((prev) => prev.filter((item) => item.id !== compositeId));
    } catch (err) {
      setSavedError(
        err instanceof Error && err.message
          ? err.message
          : "Could not delete saved composite."
      );
    } finally {
      setDeletingId("");
    }
  }

  function handleGenerateFromFlow() {
    setActivePage("preview");
    handleGeneratePreview();
  }

  function handleResetSession() {
    setRecallText("");
    setHasExtracted(false);
    setExtractedKeys([]);
    setExtractError("");
    setRenderError("");
    setPreview(null);
    setNoseWidth(0);
    setJawWidth(0);
    setPerceivedGender("unspecified");
    setFaceShape("unspecified");
    setFaceLength("unspecified");
    setEyebrowThickness("unspecified");
    setSkinTone("medium");
    setHairStyle("short");
    setHairLength("unspecified");
    setHairColor("dark_brown");
    setCertainty({
      nose_width: "fairly_certain",
      jaw_width: "somewhat_uncertain",
    });
    if (schema.length > 0) {
      const reset = {};
      schema.forEach((item) => {
        reset[item.key] = {
          key: item.key,
          value: item.default || "unspecified",
          source: item.default ? "default" : "unspecified",
          matched_phrase: "",
          suggested_uncertainty_cue: null,
        };
      });
      setAttributes(reset);
    }
  }

  function handleUseSample(text) {
    setRecallText(text);
    setHasExtracted(false);
    setExtractError("");
    setActivePage("new-composite");
  }

  const wordCount = useMemo(() => {
    const trimmed = recallText.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [recallText]);

  const unrenderedSelected = useMemo(() => {
    return schema
      .filter((item) => !item.supported_in_render)
      .filter((item) => attributes[item.key]?.value && attributes[item.key].value !== "unspecified")
      .map((item) => `${item.label}: ${attributes[item.key].value.replace(/_/g, " ")}`);
  }, [schema, attributes]);

  const certaintyCounts = useMemo(() => {
    const counts = {
      fairly_certain: 0,
      somewhat_uncertain: 0,
      explicitly_unsure: 0,
      not_remembered: 0,
    };
    Object.values(certainty).forEach((value) => {
      if (value in counts) counts[value] += 1;
    });
    return counts;
  }, [certainty]);

  const currentNav = NAV_ITEMS.find((item) => item.id === activePage) || NAV_ITEMS[5];

  let runtimeNote = "Checking backend health endpoint…";
  if (connectionState === "connected") {
    if (blenderAvailable === true) {
      runtimeNote = "Backend ready · Blender 4.2 detected";
    } else if (blenderAvailable === false) {
      runtimeNote = "Backend ready · Blender 4.2 not found at configured path";
    } else {
      runtimeNote = "Backend ready";
    }
  } else if (connectionState === "offline") {
    runtimeNote = `Backend unreachable at ${API_BASE_URL}`;
  }

  const approxHairSelected = hairStyle === "wavy" || hairStyle === "bun";

  const canGenerate =
    connectionState === "connected" &&
    blenderAvailable !== false &&
    !isRendering;

  let viewportMeta = "Empty Stage";
  if (isRendering) {
    viewportMeta = "Rendering…";
  } else if (preview) {
    const parts = [
      preview.perceivedGender !== "unspecified" ? preview.perceivedGender : null,
      `Skin ${preview.skinTone}`,
      preview.hairStyle !== "unspecified"
        ? `Hair ${preview.hairStyle}`
        : preview.hairLength !== "unspecified"
          ? `Hair ${preview.hairLength}`
          : null,
      preview.hairColor !== "unspecified" ? preview.hairColor : null,
      preview.faceShape !== "unspecified" ? `Face ${preview.faceShape}` : null,
      preview.faceLength !== "unspecified" ? `Len ${preview.faceLength}` : null,
      `Nose ${preview.noseWidth.toFixed(2)}`,
      `Jaw ${preview.jawWidth.toFixed(2)}`,
      preview.eyebrowThickness !== "unspecified" ? `Brows ${preview.eyebrowThickness}` : null,
      `${preview.renderSeconds}s`,
    ].filter(Boolean);
    viewportMeta = parts.join(" · ");
  }

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Primary navigation">
        <div className="brand">
          <div className="brand-icon">
            <BrandMark />
          </div>
          <div className="brand-text">
            <span className="brand-name">Facial Composite</span>
            <span className="brand-subtitle">3D Reconstruction Studio</span>
          </div>
        </div>

        <nav className="nav-section" aria-label="Studio pages">
          <span className="nav-label">Studio</span>
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`nav-item${activePage === item.id ? " is-active" : ""}`}
              aria-current={activePage === item.id ? "page" : undefined}
              onClick={() => setActivePage(item.id)}
            >
              <NavIcon id={item.id} />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="env-row">
            <span className="env-label">API</span>
            <span className="env-value">
              {API_BASE_URL.replace(/^https?:\/\//, "")}
            </span>
          </div>
          <div className="env-row">
            <span className="env-label">Blender 4.2</span>
            <span className="env-value">
              {connectionState === "connected" && blenderAvailable !== null
                ? blenderAvailable
                  ? "Detected"
                  : "Not found"
                : "—"}
            </span>
          </div>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-title-group">
            <h1 className="page-title">{currentNav.label}</h1>
            <p className="page-subtitle">{currentNav.subtitle}</p>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className={`topbar-mode-btn${
                activePage === "research-mode" ? " is-active" : ""
              }`}
              onClick={() => setActivePage("research-mode")}
            >
              Research Mode
            </button>

            <div
              className={`status-pill is-${connectionState}`}
              role="status"
              aria-live="polite"
              title={`Health endpoint: ${API_BASE_URL}/health`}
            >
              <span className="status-dot" aria-hidden="true" />
              <span className="status-text">
                {STATUS_LABELS[connectionState]}
              </span>
            </div>
          </div>
        </header>

        <main className="workspace-content">
          {activePage === "preview" && (
            <div className="workspace-grid">
              <section
                className="preview-panel"
                aria-label="3D composite preview panel"
                aria-busy={isRendering}
              >
                <div className="preview-grid" aria-hidden="true" />

                <div className="preview-header">
                  <span className="preview-label">3D Viewport</span>
                  <span className="preview-meta">{viewportMeta}</span>
                </div>

                {preview ? (
                  <div className={`preview-image-frame${isRendering ? " is-dimmed" : ""}`}>
                    <img
                      src={preview.url}
                      alt={`Rendered 3D facial composite preview with nose width ${preview.noseWidth.toFixed(2)} and jaw width ${preview.jawWidth.toFixed(2)}`}
                      className="preview-image"
                    />
                  </div>
                ) : (
                  !isRendering && (
                    <div className="empty-state">
                      <div className="empty-icon">
                        <ViewportPlaceholderIcon />
                      </div>
                      <h2 className="empty-title">No composite generated yet.</h2>
                      <p className="empty-description">
                        Adjust the nose and jaw width sliders, or extract
                        attributes from a description in New Composite, then
                        click Generate Preview.
                      </p>
                      <p className="empty-status-note">{runtimeNote}</p>
                    </div>
                  )
                )}

                {isRendering && (
                  <div className="render-overlay" role="status" aria-live="polite">
                    <div className="render-spinner" aria-hidden="true" />
                    <p className="render-overlay-title">
                      Rendering preview in Blender… ({renderElapsedSec}s)
                    </p>
                    <p className="render-overlay-subtitle">
                      Cycles CPU render with fitted eyes &amp; hair. Usually takes
                      45–75 seconds.
                    </p>
                    <button
                      type="button"
                      className="secondary-btn"
                      style={{ marginTop: "14px" }}
                      onClick={handleCancelRender}
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </section>

              <aside className="controls-panel" aria-label="Facial feature controls">
                <div className="controls-header">
                  <h2 className="controls-title">Feature Controls</h2>
                  <p className="controls-subtitle">
                    Live Blender morph weights. Edit and regenerate anytime.
                  </p>
                </div>

                <form className="controls-form" onSubmit={handleGeneratePreview}>
                  <div className="slider-group">
                    <div className="slider-label-row">
                      <label htmlFor="nose-width-slider" className="slider-label">
                        Nose Width
                      </label>
                      <span className="slider-value">{noseWidth.toFixed(2)}</span>
                    </div>
                    <input
                      id="nose-width-slider"
                      type="range"
                      min="-1"
                      max="1"
                      step="0.05"
                      value={noseWidth}
                      disabled={isRendering}
                      onChange={(event) => setNoseWidth(Number(event.target.value))}
                      className="range-input"
                    />
                    <div className="slider-scale" aria-hidden="true">
                      <span>Narrow</span>
                      <span>Default</span>
                      <span>Wide</span>
                    </div>
                  </div>

                  <div className="slider-group">
                    <div className="slider-label-row">
                      <label htmlFor="jaw-width-slider" className="slider-label">
                        Jaw Width
                      </label>
                      <span className="slider-value">{jawWidth.toFixed(2)}</span>
                    </div>
                    <input
                      id="jaw-width-slider"
                      type="range"
                      min="-1"
                      max="1"
                      step="0.05"
                      value={jawWidth}
                      disabled={isRendering}
                      onChange={(event) => setJawWidth(Number(event.target.value))}
                      className="range-input"
                    />
                    <div className="slider-scale" aria-hidden="true">
                      <span>Narrow</span>
                      <span>Default</span>
                      <span>Wide</span>
                    </div>
                  </div>

                  <div className="slider-group">
                    <div className="slider-label-row">
                      <label htmlFor="preview-gender" className="slider-label">
                        Presentation (Gender)
                      </label>
                    </div>
                    <select
                      id="preview-gender"
                      className="select-input"
                      value={perceivedGender}
                      disabled={isRendering}
                      onChange={(event) => setPerceivedGender(event.target.value)}
                    >
                      {GENDER_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="slider-group">
                    <div className="slider-label-row">
                      <label htmlFor="preview-face-shape" className="slider-label">
                        Face Shape
                      </label>
                    </div>
                    <select
                      id="preview-face-shape"
                      className="select-input"
                      value={faceShape}
                      disabled={isRendering}
                      onChange={(event) => setFaceShape(event.target.value)}
                    >
                      {FACE_SHAPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="slider-group">
                    <div className="slider-label-row">
                      <label htmlFor="preview-face-length" className="slider-label">
                        Face Length
                      </label>
                    </div>
                    <select
                      id="preview-face-length"
                      className="select-input"
                      value={faceLength}
                      disabled={isRendering}
                      onChange={(event) => setFaceLength(event.target.value)}
                    >
                      {FACE_LENGTH_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="slider-group">
                    <div className="slider-label-row">
                      <label htmlFor="preview-eyebrow-thickness" className="slider-label">
                        Eyebrow Thickness
                      </label>
                    </div>
                    <select
                      id="preview-eyebrow-thickness"
                      className="select-input"
                      value={eyebrowThickness}
                      disabled={isRendering}
                      onChange={(event) => setEyebrowThickness(event.target.value)}
                    >
                      {EYEBROW_THICKNESS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="slider-group">
                    <div className="slider-label-row">
                      <label htmlFor="preview-skin-tone" className="slider-label">
                        Skin Tone
                      </label>
                    </div>
                    <select
                      id="preview-skin-tone"
                      className="select-input"
                      value={skinTone}
                      disabled={isRendering}
                      onChange={(event) => setSkinTone(event.target.value)}
                    >
                      {SKIN_TONE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="slider-group">
                    <div className="slider-label-row">
                      <label htmlFor="preview-hair-style" className="slider-label">
                        Hair Style
                      </label>
                    </div>
                    <select
                      id="preview-hair-style"
                      className="select-input"
                      value={hairStyle}
                      disabled={isRendering}
                      onChange={(event) => setHairStyle(event.target.value)}
                    >
                      {HAIR_STYLE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="slider-group">
                    <div className="slider-label-row">
                      <label htmlFor="preview-hair-length" className="slider-label">
                        Hair Length
                      </label>
                    </div>
                    <select
                      id="preview-hair-length"
                      className="select-input"
                      value={hairLength}
                      disabled={isRendering}
                      onChange={(event) => setHairLength(event.target.value)}
                    >
                      {HAIR_LENGTH_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="slider-group">
                    <div className="slider-label-row">
                      <label htmlFor="preview-hair-color" className="slider-label">
                        Hair Color
                      </label>
                    </div>
                    <select
                      id="preview-hair-color"
                      className="select-input"
                      value={hairColor}
                      disabled={isRendering}
                      onChange={(event) => setHairColor(event.target.value)}
                    >
                      {HAIR_COLOR_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {approxHairSelected && (
                    <p className="controls-hint">
                      Note: Using closest installed MPFB mesh for &ldquo;{hairStyle}&rdquo;.
                    </p>
                  )}

                  <button
                    type="submit"
                    className="generate-btn"
                    disabled={!canGenerate}
                  >
                    {isRendering
                      ? "Rendering…"
                      : preview
                        ? "Regenerate Preview"
                        : "Generate Preview"}
                  </button>

                  <button
                    type="button"
                    className="secondary-btn"
                    style={{ width: "100%" }}
                    onClick={handleSaveComposite}
                    disabled={!preview || !preview.filename || isSaving || connectionState !== "connected"}
                  >
                    {isSaving ? "Saving…" : "Save Composite"}
                  </button>

                  {saveStatus.message && (
                    <div
                      className={saveStatus.type === "error" ? "error-banner" : "success-banner"}
                      role={saveStatus.type === "error" ? "alert" : "status"}
                    >
                      <p className={saveStatus.type === "error" ? "error-message" : "success-message"}>
                        {saveStatus.message}
                      </p>
                    </div>
                  )}

                  <button
                    type="button"
                    className="secondary-btn"
                    style={{ width: "100%" }}
                    onClick={() => setActivePage("new-composite")}
                  >
                    Edit Description &amp; Attributes
                  </button>

                  {unrenderedSelected.length > 0 && (
                    <div className="pending-note">
                      <strong className="pending-note-title">
                        Not yet rendered in Blender
                      </strong>
                      <p className="pending-note-body">
                        {unrenderedSelected.join(" · ")}
                      </p>
                    </div>
                  )}

                  {connectionState === "offline" && (
                    <p className="controls-hint">
                      Start the FastAPI backend on port 8000 to enable rendering.
                    </p>
                  )}

                  {connectionState === "connected" && blenderAvailable === false && (
                    <div className="pending-note" role="status">
                      <strong className="pending-note-title">
                        3D preview unavailable on this backend
                      </strong>
                      <p className="pending-note-body">
                        Blender 4.2 is not installed on this server
                        (blender_available: false). Feature extraction still
                        works; 3D rendering requires running locally with
                        Blender 4.2.
                      </p>
                    </div>
                  )}

                  {renderError && (
                    <div className="error-banner" role="alert">
                      <strong className="error-title">Render failed</strong>
                      <p className="error-message">{renderError}</p>
                    </div>
                  )}
                </form>
              </aside>
            </div>
          )}

          {activePage === "research-mode" && (
            <GuidedFlow
              recallText={recallText}
              onRecallTextChange={(val) => {
                setRecallText(val);
                setHasExtracted(false);
              }}
              wordCount={wordCount}
              schema={schema}
              attributes={attributes}
              extractedKeys={extractedKeys}
              hasExtracted={hasExtracted}
              isExtracting={isExtracting}
              extractError={extractError}
              onExtract={handleExtractFeatures}
              onAttributeChange={handleAttributeChange}
              certainty={certainty}
              onCertaintyChange={(key, value) =>
                setCertainty((prev) => ({ ...prev, [key]: value }))
              }
              certaintyLevels={CERTAINTY_LEVELS}
              connectionState={connectionState}
              blenderAvailable={blenderAvailable}
              isRendering={isRendering}
              renderElapsedSec={renderElapsedSec}
              renderError={renderError}
              preview={preview}
              onGeneratePreview={() => handleGeneratePreview()}
              onCancelRender={handleCancelRender}
              onResetSession={handleResetSession}
            />
          )}

          {activePage === "riddle" && (
            <RiddleActivity onContinue={() => setActivePage("new-composite")} />
          )}

          {activePage === "new-composite" && (
            <CompositeFlow
              recallText={recallText}
              onRecallTextChange={(val) => {
                setRecallText(val);
                setHasExtracted(false);
              }}
              wordCount={wordCount}
              schema={schema}
              attributes={attributes}
              extractedKeys={extractedKeys}
              hasExtracted={hasExtracted}
              isExtracting={isExtracting}
              extractError={extractError}
              onExtract={handleExtractFeatures}
              onAttributeChange={handleAttributeChange}
              noseWidth={noseWidth}
              jawWidth={jawWidth}
              perceivedGender={perceivedGender}
              faceShape={faceShape}
              faceLength={faceLength}
              eyebrowThickness={eyebrowThickness}
              skinTone={skinTone}
              hairStyle={hairStyle}
              hairLength={hairLength}
              hairColor={hairColor}
              connectionState={connectionState}
              blenderAvailable={blenderAvailable}
              isRendering={isRendering}
              onGenerateAndPreview={handleGenerateFromFlow}
              onOpenSamples={() => setActivePage("samples")}
              onOpenPreview={() => setActivePage("preview")}
            />
          )}

          {activePage === "samples" && (
            <SampleTests onUseSample={handleUseSample} />
          )}

          {activePage === "dashboard" && (
            <div className="page-stack">
              <div className="metrics-grid">
                <div className="metric-card">
                  <span className="metric-label">Backend Status</span>
                  <span className="metric-value">{STATUS_LABELS[connectionState]}</span>
                </div>
                <div className="metric-card">
                  <span className="metric-label">Blender 4.2</span>
                  <span className="metric-value">
                    {blenderAvailable === true
                      ? "Detected"
                      : blenderAvailable === false
                        ? "Missing"
                        : "—"}
                  </span>
                </div>
                <div className="metric-card">
                  <span className="metric-label">Session Renders</span>
                  <span className="metric-value">{sessionRenders.length}</span>
                </div>
                <div className="metric-card">
                  <span className="metric-label">Extracted Fields</span>
                  <span className="metric-value">{extractedKeys.length}</span>
                </div>
              </div>

              <div className="section-card">
                <h2 className="section-title">Rebuild Progress</h2>
                <p className="section-subtitle">
                  Rule-based feature extraction (POST /api/extract) and live
                  Blender 4.2 rendering for Nose Width and Jaw Width are active.
                  Additional Blender morphs, hair fitting, and SQLite session
                  persistence are not wired yet.
                </p>
                <div className="button-row">
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => setActivePage("samples")}
                  >
                    Sample Tests
                  </button>
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => setActivePage("riddle")}
                  >
                    Riddle Activity
                  </button>
                  <button
                    type="button"
                    className="primary-btn"
                    onClick={() => setActivePage("new-composite")}
                  >
                    New Composite
                  </button>
                </div>
              </div>
            </div>
          )}

          {activePage === "uncertainty" && (
            <div className="page-stack">
              <div className="section-card">
                <h2 className="section-title">Per-Feature Certainty</h2>
                <p className="section-subtitle">
                  Rating scale restored from the original prototype for the two
                  morph controls currently connected to Blender.
                </p>

                <div className="certainty-bar" aria-hidden="true">
                  {CERTAINTY_LEVELS.map((level) => (
                    <div
                      key={level.key}
                      className={`certainty-seg ${level.className}`}
                      style={{ width: `${(certaintyCounts[level.key] / 2) * 100}%` }}
                    />
                  ))}
                </div>
                <div className="certainty-legend">
                  {CERTAINTY_LEVELS.map((level) => (
                    <span key={level.key} className="certainty-legend-item">
                      <span className={`certainty-dot ${level.className}`} />
                      {level.label} ({certaintyCounts[level.key]})
                    </span>
                  ))}
                </div>

                <div className="certainty-list">
                  {[
                    { key: "nose_width", label: "Nose Width", value: noseWidth },
                    { key: "jaw_width", label: "Jaw Width", value: jawWidth },
                  ].map((feature) => (
                    <div key={feature.key} className="certainty-row">
                      <div>
                        <div className="slider-label">{feature.label}</div>
                        <div className="field-hint">
                          Current slider value: {feature.value.toFixed(2)}
                        </div>
                      </div>
                      <select
                        className="select-input"
                        value={certainty[feature.key]}
                        onChange={(event) =>
                          setCertainty((prev) => ({
                            ...prev,
                            [feature.key]: event.target.value,
                          }))
                        }
                      >
                        {CERTAINTY_LEVELS.map((level) => (
                          <option key={level.key} value={level.key}>
                            {level.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>

                <div className="button-row">
                  <button
                    type="button"
                    className="primary-btn"
                    onClick={() => setActivePage("preview")}
                  >
                    Open Preview Controls
                  </button>
                </div>
              </div>
            </div>
          )}

          {activePage === "saved" && (
            <div className="page-stack">
              <div className="section-card">
                <div className="section-header-row">
                  <div>
                    <h2 className="section-title">Saved Composites</h2>
                    <p className="section-subtitle">
                      Composites saved to the backend SQLite database remain available across browser refreshes. On Render without a persistent disk, local container storage resets on redeploy or restart.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={fetchSavedComposites}
                    disabled={isLoadingSaved || connectionState !== "connected"}
                  >
                    {isLoadingSaved ? "Refreshing…" : "Refresh"}
                  </button>
                </div>

                {savedError && (
                  <div className="error-banner" role="alert" style={{ marginBottom: "12px" }}>
                    <strong className="error-title">Saved composites error</strong>
                    <p className="error-message">{savedError}</p>
                  </div>
                )}

                {isLoadingSaved && savedComposites.length === 0 ? (
                  <div className="inline-empty">Loading saved composites…</div>
                ) : savedComposites.length === 0 ? (
                  <div className="inline-empty">
                    No composites saved yet. Generate a preview and click Save Composite to store it here.
                  </div>
                ) : (
                  <div className="saved-grid">
                    {savedComposites.map((item) => {
                      const params = item.render_params || {};
                      const skin = params.skin_tone || item.attributes?.skin_tone || "medium";
                      const hairStyleVal = params.hair_style || item.attributes?.hair_style || "unspecified";
                      const hairLengthVal = params.hair_length || item.attributes?.hair_length || "unspecified";
                      const hairColorVal = params.hair_color || item.attributes?.hair_color || "unspecified";
                      const noseVal = typeof params.nose_width === "number" ? params.nose_width.toFixed(2) : "0.00";
                      const jawVal = typeof params.jaw_width === "number" ? params.jaw_width.toFixed(2) : "0.00";
                      const createdLabel = item.created_at
                        ? new Date(item.created_at).toLocaleString()
                        : "Unknown date";
                      const recallSnippet = item.recall_text
                        ? item.recall_text.length > 90
                          ? `${item.recall_text.slice(0, 90)}…`
                          : item.recall_text
                        : "No recall description recorded.";

                      return (
                        <div key={item.id} className="saved-card saved-card-static">
                          <img
                            src={`${API_BASE_URL}${item.image_url}`}
                            alt={`Saved composite ${item.id}`}
                            className="saved-thumb"
                          />
                          <span className="saved-time">{createdLabel}</span>
                          <p className="saved-recall">{recallSnippet}</p>
                          <span className="saved-meta">
                            Skin {skin} · {hairStyleVal !== "unspecified" ? hairStyleVal : hairLengthVal}
                            {hairColorVal !== "unspecified" ? ` (${hairColorVal})` : ""}
                          </span>
                          <span className="saved-time">
                            Nose {noseVal} · Jaw {jawVal}
                          </span>
                          <div className="saved-actions">
                            <button
                              type="button"
                              className="secondary-btn saved-action-btn"
                              onClick={() => handleOpenSavedComposite(item)}
                            >
                              Open
                            </button>
                            <button
                              type="button"
                              className="danger-btn saved-action-btn"
                              onClick={() => handleDeleteComposite(item.id)}
                              disabled={deletingId === item.id}
                            >
                              {deletingId === item.id ? "Deleting…" : "Delete"}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {sessionRenders.length > 0 && (
                <div className="section-card">
                  <h2 className="section-title">Current Session Previews</h2>
                  <p className="section-subtitle">
                    Unsaved previews generated during this browser session.
                  </p>
                  <div className="saved-grid">
                    {sessionRenders.map((item) => (
                      <button
                        key={item.filename}
                        type="button"
                        className="saved-card"
                        onClick={() => {
                          setPreview(item);
                          setSaveStatus({ type: "", message: "" });
                          setNoseWidth(item.noseWidth);
                          setJawWidth(item.jawWidth);
                          setPerceivedGender(item.perceivedGender || "unspecified");
                          setFaceShape(item.faceShape || "unspecified");
                          setFaceLength(item.faceLength || "unspecified");
                          setEyebrowThickness(item.eyebrowThickness || "unspecified");
                          setSkinTone(item.skinTone || "medium");
                          setHairStyle(item.hairStyle || "unspecified");
                          setHairLength(item.hairLength || "unspecified");
                          setHairColor(item.hairColor || "unspecified");
                          setActivePage("preview");
                        }}
                      >
                        <img src={item.url} alt={item.filename} className="saved-thumb" />
                        <span className="saved-meta">
                          Skin {item.skinTone} · {item.hairStyle !== "unspecified" ? item.hairStyle : item.hairLength}
                          {item.hairColor !== "unspecified" ? ` (${item.hairColor})` : ""}
                        </span>
                        <span className="saved-time">
                          Nose {item.noseWidth.toFixed(2)} · Jaw {item.jawWidth.toFixed(2)} · {item.renderSeconds}s
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activePage === "settings" && (
            <div className="page-stack">
              <div className="section-card">
                <h2 className="section-title">Environment</h2>
                <p className="section-subtitle">
                  Live configuration reported by the FastAPI backend. No
                  database or additional settings backend is connected yet.
                </p>

                <div className="settings-list">
                  <div className="settings-row">
                    <span className="env-label">Backend URL</span>
                    <span className="env-value">{API_BASE_URL}</span>
                  </div>
                  <div className="settings-row">
                    <span className="env-label">Health Endpoint</span>
                    <span className="env-value">{STATUS_LABELS[connectionState]}</span>
                  </div>
                  <div className="settings-row">
                    <span className="env-label">Blender 4.2</span>
                    <span className="env-value">
                      {blenderAvailable === true
                        ? "Detected"
                        : blenderAvailable === false
                          ? "Not found"
                          : "Unverified"}
                    </span>
                  </div>
                  <div className="settings-row">
                    <span className="env-label">Active App Port</span>
                    <span className="env-value">{window.location.origin}</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
