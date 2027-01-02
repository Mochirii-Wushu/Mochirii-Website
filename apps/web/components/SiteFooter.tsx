import Link from "next/link";
import { useEffect, useState } from "react";
import { guildYear } from "@/lib/guild-year";

export function SiteFooter({ year: initialYear }: { year: number }) {
  const [year, setYear] = useState(initialYear);

  // Static pages can outlive the build year. Check again on resume and at rollover.
  useEffect(() => {
    let timer: number;
    function sync() {
      window.clearTimeout(timer);
      const current = guildYear();
      setYear(current);
      const next = Date.UTC(current, 11, 31, 16);
      timer = window.setTimeout(sync, Math.min(2_000_000_000, Math.max(1, next - Date.now())));
    }
    timer = window.setTimeout(sync, 0);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  return (
    <footer className="site-footer" role="contentinfo">
      <div className="footer-wrap">
        <div className="footer-bottom">
          <div className="footer-meta">
            <span id="copyright-text">© {year} Mōchirīī</span>
            <span className="dot" aria-hidden="true">•</span>
            <span className="footer-dim">Where Winds Meet</span>
          </div>
          <nav className="footer-legal" aria-label="Privacy and support">
            <Link href="/privacy">Privacy</Link>
            <Link href="/meta-data-deletion">Data Deletion</Link>
            <a href="mailto:support@mochirii.com">support@mochirii.com</a>
          </nav>
        </div>
      </div>
    </footer>
  );
}
