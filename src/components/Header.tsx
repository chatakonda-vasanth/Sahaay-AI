export function Header() {
  return (
    <header className="site-header">
      <div className="wrap site-header__inner">
        <a className="brand" href="#top">
          <span className="brand__mark" aria-hidden="true">
            S
          </span>
          <span className="brand__text">
            <span className="brand__name">SahaayAI</span>
            <span className="brand__tagline">From messy situation to safe next step</span>
          </span>
        </a>
        <nav aria-label="Page sections" className="site-nav">
          <a href="#try">Try it</a>
          <a href="#how">How it works</a>
          <a href="#limits">Limits</a>
        </nav>
      </div>
    </header>
  );
}
