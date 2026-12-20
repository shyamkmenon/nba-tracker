// The footer of every page: who made the app, and the college's copyright (texts set in Administration → Branding).
import { useBranding } from '../branding.js';

export default function Footer({ className = '' }) {
  const b = useBranding();
  return (
    <footer className={`site-footer ${className}`.trim()}>
      <p>
        Designed &amp; Developed with{' '}
        <svg className="heart" viewBox="0 0 24 24" width="14" height="14" role="img" aria-label="love">
          <path fill="currentColor" d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
        </svg>{' '}
        by the {b.credit}
      </p>
      <p className="copy">© {new Date().getFullYear()} {b.copyright}. All rights reserved.</p>
    </footer>
  );
}
