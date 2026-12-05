export function Hero() {
  return (
    <section className="hero" aria-labelledby="hero-heading">
      <div className="wrap">
        <p className="eyebrow">Multimodal intent-to-action assistant</p>
        <h1 id="hero-heading">
          Say it however you can.
          <br />
          Get a structured, honest next step.
        </h1>
        <p className="hero__lede">
          SahaayAI turns a rushed voice note, a photo or a panicked paragraph into a validated plan:
          what is happening, what is missing, what to do first, and which parts are <em>not</em>{' '}
          verified. Every call or share needs your explicit confirmation.
        </p>
        <ul className="hero__points">
          <li>
            <strong>Understands</strong> text, voice dictation and photos.
          </li>
          <li>
            <strong>Checks</strong> the model against a fixed schema, an action allowlist and a
            wording-based urgency floor.
          </li>
          <li>
            <strong>Shows its evidence</strong> instead of pretending to have live data.
          </li>
        </ul>
        <div className="hero__actions">
          <a className="button button--primary" href="#try">
            Analyse a situation
          </a>
          <a className="button button--ghost" href="#how">
            How it decides
          </a>
        </div>
      </div>
    </section>
  );
}
