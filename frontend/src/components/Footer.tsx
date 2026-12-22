import { BrandWord } from './BrandMark';
import { SITE, ROUTES, REPOS } from '../config/site';

export function Footer() {
  return (
    <footer className="sb-footer">
      <div className="sb-footer-bottom">
        <span className="sb-footer-brand">
          <BrandWord markSize={26} />
        </span>
        <span className="sb-footer-copy">© 2026 {SITE.name}</span>
        <span className="sb-footer-links">
          <a className="sb-footer-link" href={ROUTES.privacy}>
            Privacy
          </a>
          <a className="sb-footer-link" href={ROUTES.terms}>
            Terms
          </a>
          <a className="sb-footer-link" href={ROUTES.contact}>
            Contact
          </a>
          {/* Said in plain view as well as in the JSON-LD, which must match visible text. */}
          <a className="sb-footer-link" href={REPOS.site} target="_blank" rel="noopener noreferrer">
            Open source (MIT)
          </a>
        </span>
      </div>
    </footer>
  );
}
