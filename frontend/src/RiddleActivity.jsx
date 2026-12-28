import { useEffect, useRef, useState } from "react";

// Ported directly from FaceCompositePrototype/templates/preparation.html
const RIDDLES = [
  {
    question:
      "I have hands but cannot clap. I tell you the time, but cannot talk. What am I?",
    answer: "A clock",
  },
  {
    question: "The more you take, the more you leave behind. What am I?",
    answer: "Footsteps",
  },
  {
    question:
      "I speak without a mouth and hear without ears. I have no body, but I come alive with the wind. What am I?",
    answer: "An echo",
  },
];

const BREATH_PHASES = [
  { label: "Inhale", durationMs: 4000, key: "inhale" },
  { label: "Hold", durationMs: 4000, key: "hold" },
  { label: "Exhale", durationMs: 4000, key: "exhale" },
  { label: "Hold", durationMs: 4000, key: "hold" },
];

const TOTAL_ROUNDS = 3;

export default function RiddleActivity({
  onContinue,
  initialMode = "riddle",
  continueLabel = "Continue to New Composite",
}) {
  const [mode, setMode] = useState(initialMode); // "riddle" | "breathing"
  const [riddleIndex, setRiddleIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);

  const [breathingActive, setBreathingActive] = useState(false);
  const [breathingDone, setBreathingDone] = useState(false);
  const [phaseIndex, setPhaseIndex] = useState(0);
  const [round, setRound] = useState(1);
  const timerRef = useRef(null);

  useEffect(() => {
    setMode(initialMode);
    resetBreathing();
  }, [initialMode]);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  function resetBreathing() {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setBreathingActive(false);
    setBreathingDone(false);
    setPhaseIndex(0);
    setRound(1);
  }

  function handleModeChange(nextMode) {
    resetBreathing();
    setMode(nextMode);
  }

  function startBreathing() {
    resetBreathing();
    setBreathingActive(true);
    let currentPhase = 0;
    let currentRound = 1;

    function tick() {
      if (currentRound > TOTAL_ROUNDS) {
        setBreathingActive(false);
        setBreathingDone(true);
        return;
      }
      setPhaseIndex(currentPhase);
      setRound(currentRound);

      const duration = BREATH_PHASES[currentPhase].durationMs;
      currentPhase += 1;
      if (currentPhase >= BREATH_PHASES.length) {
        currentPhase = 0;
        currentRound += 1;
      }
      timerRef.current = window.setTimeout(tick, duration);
    }

    tick();
  }

  function handleNextRiddle() {
    if (riddleIndex < RIDDLES.length - 1) {
      setRiddleIndex((prev) => prev + 1);
      setRevealed(false);
    }
  }

  function handleRestartRiddles() {
    setRiddleIndex(0);
    setRevealed(false);
  }

  const currentRiddle = RIDDLES[riddleIndex];
  const isLastRiddle = riddleIndex === RIDDLES.length - 1;
  const activePhase = BREATH_PHASES[phaseIndex];

  return (
    <div className="page-stack">
      <div className="section-card">
        <div className="section-header-row">
          <div>
            <h2 className="section-title">Brief Mental Warm-Up</h2>
            <p className="section-subtitle">
              Optional preparation restored from the original prototype before
              describing the face you remember.
            </p>
          </div>

          <div className="segmented-toggle" role="tablist" aria-label="Warm-up mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "riddle"}
              className={`segmented-btn${mode === "riddle" ? " is-active" : ""}`}
              onClick={() => handleModeChange("riddle")}
            >
              Riddles
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "breathing"}
              className={`segmented-btn${mode === "breathing" ? " is-active" : ""}`}
              onClick={() => handleModeChange("breathing")}
            >
              Breathing
            </button>
          </div>
        </div>

        {mode === "riddle" ? (
          <div className="riddle-card">
            <div className="riddle-progress">
              Riddle {riddleIndex + 1} of {RIDDLES.length}
            </div>
            <p className="riddle-question">{currentRiddle.question}</p>

            {revealed && (
              <div className="riddle-answer" role="status">
                Answer: <strong>{currentRiddle.answer}</strong>
              </div>
            )}

            <div className="button-row">
              {!revealed && (
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => setRevealed(true)}
                >
                  Reveal Answer
                </button>
              )}

              {!isLastRiddle ? (
                <button
                  type="button"
                  className="primary-btn"
                  onClick={handleNextRiddle}
                >
                  Next Riddle
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={handleRestartRiddles}
                  >
                    Start Over
                  </button>
                  <button
                    type="button"
                    className="primary-btn"
                    onClick={onContinue}
                  >
                    {continueLabel}
                  </button>
                </>
              )}

              <button
                type="button"
                className="ghost-link-btn"
                onClick={onContinue}
              >
                Skip preparation
              </button>
            </div>
          </div>
        ) : (
          <div className="breathing-stage">
            <div
              className={`breathing-ring${
                breathingActive ? ` is-${activePhase.key}` : ""
              }${breathingDone ? " is-done" : ""}`}
            >
              {breathingDone
                ? "Done"
                : breathingActive
                  ? activePhase.label
                  : "Ready"}
            </div>
            <p className="breathing-caption">
              {breathingDone
                ? "Exercise complete. Continue when ready."
                : breathingActive
                  ? `${activePhase.label} — 4 seconds (Round ${round} of ${TOTAL_ROUNDS})`
                  : "Box breathing: 3 rounds of 4-second Inhale, Hold, Exhale, Hold."}
            </p>
            <div className="button-row">
              {!breathingActive && !breathingDone && (
                <button
                  type="button"
                  className="primary-btn"
                  onClick={startBreathing}
                >
                  Start Exercise
                </button>
              )}
              {breathingDone && (
                <>
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={startBreathing}
                  >
                    Repeat
                  </button>
                  <button
                    type="button"
                    className="primary-btn"
                    onClick={onContinue}
                  >
                    {continueLabel}
                  </button>
                </>
              )}
              <button
                type="button"
                className="ghost-link-btn"
                onClick={onContinue}
              >
                Skip exercise
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
