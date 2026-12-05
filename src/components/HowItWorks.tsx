const STEPS = [
  {
    title: 'Ingest anything',
    body: 'A rushed paragraph, a browser dictation transcript, a photo, or all three. Input is normalised and length-bounded before analysis.',
  },
  {
    title: 'Read the wording first',
    body: 'A deterministic analyzer scores hazard, urgency and vulnerability cues. It sets an urgency floor that the model is not allowed to lower.',
  },
  {
    title: 'Structure with Gemini',
    body: 'Gemini fills a narrow JSON contract. It may choose action ids, but never phone numbers or free-form capabilities.',
  },
  {
    title: 'Validate, then confirm',
    body: 'Output is schema-checked, allowlisted and cross-checked. Calling or sharing stays behind an explicit confirmation.',
  },
];

export function HowItWorks() {
  return (
    <section className="section" id="how" aria-labelledby="how-heading">
      <div className="wrap">
        <div className="section__head">
          <h2 id="how-heading">How it decides, and where it stops</h2>
          <p>
            The model is one component, not the authority. Deterministic code decides what the model
            is allowed to say and what happens next.
          </p>
        </div>
        <ol className="steps">
          {STEPS.map((step, index) => (
            <li key={step.title} className="steps__item">
              <span className="steps__num" aria-hidden="true">
                {index + 1}
              </span>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </li>
          ))}
        </ol>

        <div className="trust-grid">
          <div className="panel panel--flush">
            <h3>Verified, inferred, unavailable</h3>
            <p>
              Every result labels each piece of evidence as your account, engine inference, a static
              directory, or unavailable live data. The app does not connect to weather, traffic or
              official alert feeds, and says so on every analysis.
            </p>
          </div>
          <div className="panel panel--flush">
            <h3>Human confirmation by design</h3>
            <p>
              Consequential steps - calls, sharing a location, contacting a clinician - are gated.
              Numbers come from a fixed directory, never from model text, and nothing dials itself.
            </p>
          </div>
          <div className="panel panel--flush">
            <h3>Privacy by minimisation</h3>
            <p>
              No account, no database and no analysis history. Identifying numbers are redacted from
              the preview, request bodies are size-capped, and the server logs no request content.
            </p>
          </div>
        </div>

        <div className="panel limits" id="limits">
          <h2 id="limits-heading">Known limitations</h2>
          <ul className="plain-list">
            <li>
              <strong>No live data.</strong> Weather, road status and official alerts are not
              connected. Anything about current conditions is unverified.
            </li>
            <li>
              <strong>India-only contact directory.</strong> Short codes 112, 108, 100, 101 and 1078
              are for India. Outside India, use local services.
            </li>
            <li>
              <strong>Not a medical device.</strong> The app organises medical information and routes
              to a clinician. It does not diagnose or prescribe.
            </li>
            <li>
              <strong>Deterministic mode is a fallback.</strong> Without a Gemini key the analyzer
              reads wording, not meaning. It is conservative, and its confidence ceiling is 74%.
            </li>
            <li>
              <strong>Rate limiting is per instance.</strong> The in-memory limiter protects a
              single server instance; a distributed deployment needs a shared store.
            </li>
            <li>
              <strong>Photo understanding depends on the model.</strong> Deterministic mode does not
              interpret image content and says so.
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}
