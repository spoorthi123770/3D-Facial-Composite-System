export const SAMPLE_DESCRIPTIONS = [
  {
    id: "broad-features",
    title: "Wide Nose & Square Jaw (Live Blender Test)",
    summary: "Triggers both live Blender morphs (wide nose, wide jaw) plus face shape, eyes, eyebrows, and lips.",
    text: "He was a man with a square face and a broad jaw. He had a wide nose, maybe a straight nose, and full lips. I remember wide-set eyes and straight eyebrows, though I am not sure about his chin.",
  },
  {
    id: "uncertain-mix",
    title: "Mixed Certainty & Non-Wired Attributes",
    summary: "Shows how unmentioned features stay unspecified and uncertainty cues appear as review hints.",
    text: "She looked like she had an oval face with almond eyes and arched eyebrows. Probably a narrow nose and thin lips, with a slight smile. I couldn't tell much about her jawline.",
  },
  {
    id: "negation-check",
    title: "Negation Safeguard Test",
    summary: "Verifies negated phrases do not falsely populate attributes.",
    text: "A round face with a hooked nose and wide mouth. He did not have a wide jaw or thin lips. He had low-set brows.",
  },
];

export default function SampleTests({ onUseSample }) {
  return (
    <div className="page-stack">
      <div className="section-card">
        <div>
          <h2 className="section-title">Sample Descriptions</h2>
          <p className="section-subtitle">
            Pick a test description to load into New Composite, then run Extract
            Features to inspect real rule-based extraction before editing and
            rendering in Blender.
          </p>
        </div>

        <div className="sample-list">
          {SAMPLE_DESCRIPTIONS.map((sample) => (
            <div key={sample.id} className="sample-card">
              <div className="sample-header">
                <h3 className="sample-title">{sample.title}</h3>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => onUseSample(sample.text)}
                >
                  Load into New Composite
                </button>
              </div>
              <p className="sample-summary">{sample.summary}</p>
              <blockquote className="sample-quote">"{sample.text}"</blockquote>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
