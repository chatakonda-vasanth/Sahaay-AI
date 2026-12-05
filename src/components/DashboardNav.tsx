import { useEffect, useState } from 'react';

type Section = {
  id: string;
  label: string;
};

const SECTIONS: Section[] = [
  { id: 'home', label: 'Home' },
  { id: 'analyze', label: 'Analyze' },
  { id: 'report', label: 'Report' },
  { id: 'actions', label: 'Actions' },
  { id: 'voice', label: 'Voice' },
];

export function DashboardNav() {
  const [active, setActive] = useState<string>('home');

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const targets = SECTIONS.map((section) => document.getElementById(section.id)).filter(
      (node): node is HTMLElement => node !== null,
    );
    if (targets.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        // Pick the section with the largest visible ratio near the top.
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible.length > 0 && visible[0]?.target.id) {
          setActive(visible[0].target.id);
        }
      },
      { rootMargin: '-30% 0px -55% 0px', threshold: [0, 0.25, 0.5, 1] },
    );
    targets.forEach((target) => observer.observe(target));
    return () => observer.disconnect();
  }, []);

  const handleClick = (id: string) => (event: React.MouseEvent<HTMLAnchorElement>) => {
    const target = document.getElementById(id);
    if (target) {
      event.preventDefault();
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setActive(id);
    }
  };

  return (
    <nav className="dashboard-nav" aria-label="Dashboard sections">
      <ul className="dashboard-nav__list">
        {SECTIONS.map((section) => (
          <li key={section.id}>
            <a
              href={`#${section.id}`}
              onClick={handleClick(section.id)}
              aria-current={active === section.id ? 'true' : undefined}
              className={active === section.id ? 'is-active' : ''}
            >
              {section.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
