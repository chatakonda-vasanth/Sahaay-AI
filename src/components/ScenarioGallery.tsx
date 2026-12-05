import { DEMO_SCENARIOS, type DemoScenario } from '../core/demo-scenarios';

type Props = {
  onSelect: (scenario: DemoScenario) => void;
  disabled: boolean;
};

/**
 * Example inputs only. Each button fills the textarea and runs the real
 * pipeline - there are no canned results anywhere in this app.
 */
export function ScenarioGallery({ onSelect, disabled }: Props) {
  return (
    <section className="section" id="try" aria-labelledby="try-heading">
      <div className="wrap">
        <div className="section__head">
          <h2 id="try-heading">Start from a real-world example</h2>
          <p>
            Six different paths, not six copies of one demo. Selecting one fills the form; you can
            edit it before analysing.
          </p>
        </div>
        <ul className="scenario-grid">
          {DEMO_SCENARIOS.map((scenario) => (
            <li key={scenario.id}>
              <button
                type="button"
                className="scenario"
                onClick={() => onSelect(scenario)}
                disabled={disabled}
              >
                <span className="scenario__title">{scenario.title}</span>
                <span className="scenario__blurb">{scenario.blurb}</span>
                <span className="scenario__meta">
                  {scenario.inputMode === 'voice' ? 'Voice-style input' : 'Text input'}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
