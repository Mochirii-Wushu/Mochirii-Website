import { useEffect, useMemo, useRef, useState } from "react";
import { useLanguage } from "@/components/locale/Locale";
import { findEntries, indexEntries, queryLimit, searchHash, sections, type Section } from "@/lib/guild-search";
import { readGuildIndex } from "./read-index";

type Options = { query: string; section: Section; page: number };

export default function GuildSearch({ initial, close }: { initial: Options; close: () => void }) {
  const { t, locale } = useLanguage();
  const modal = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const first = useRef<HTMLAnchorElement>(null);
  const [draft, setDraft] = useState(initial.query);
  const [options, setOptions] = useState(initial);
  const [index, setIndex] = useState<ReturnType<typeof indexEntries> | null>(null);
  const [failed, setFailed] = useState(false);
  const [galleryUnavailable, setGalleryUnavailable] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { query, section, page } = options;
  const result = useMemo(() => findEntries(index ?? [], query, section, page), [index, query, section, page]);

  useEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    input.current?.focus();
    return () => dialog.close();
  }, []);

  useEffect(() => {
    let current = true;
    readGuildIndex().then(({ rows, aliases, galleryUnavailable }) => {
      if (!current) return;
      setIndex(indexEntries(rows, aliases));
      setGalleryUnavailable(galleryUnavailable);
    }).catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [attempt]);

  useEffect(() => {
    if (draft === query) return;
    const timer = window.setTimeout(() => setOptions({ query: draft, section, page: 1 }), 150);
    return () => window.clearTimeout(timer);
  }, [draft, query, section]);

  useEffect(() => {
    if (modal.current?.open) history.replaceState(history.state, "", searchHash(query, section, index ? result.page : page));
  }, [index, page, query, result.page, section]);

  function dismiss() {
    modal.current?.close();
    close();
  }

  function reset() {
    setDraft("");
    setOptions({ section: "All", query: "", page: 1 });
    input.current?.focus();
  }

  function retry() {
    setFailed(false);
    setGalleryUnavailable(false);
    setIndex(null);
    setAttempt((n) => n + 1);
    input.current?.focus();
  }

  function paginate(next: number) {
    setOptions({ query, section, page: next });
    requestAnimationFrame(() => first.current?.focus());
  }

  return (
    <dialog className="guild-search" aria-labelledby="guild-search-heading" ref={modal}
      onCancel={(event) => { event.preventDefault(); dismiss(); }}>
      <div className="search-row">
        <h2 id="guild-search-heading">{t("Search")} Mōchirīī</h2>
        <button type="button" onClick={dismiss}>{t("Close")}</button>
      </div>
      <form role="search" onSubmit={(event) => {
        event.preventDefault();
        setOptions({ query: draft, section, page: 1 });
        requestAnimationFrame(() => first.current?.focus());
      }}>
        <input ref={input} value={draft} type="text" inputMode="search" enterKeyHint="search"
          autoComplete="off" aria-label={t("Search titles and categories")} placeholder={t("Search titles and categories")}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" && first.current && !event.nativeEvent.isComposing) {
              event.preventDefault();
              first.current.focus();
            }
          }}
          onChange={(event) => setDraft(event.target.value)} maxLength={queryLimit} />
        <select aria-label={locale === "en" ? "Search category" : t("Category")} value={section}
          onChange={(event) => setOptions({ section: event.target.value as Section, query: draft, page: 1 })}>
          {sections.map((item) => item === "Rewards" && index && !index.some((row) => row.section === item) && section !== item
            ? null : <option key={item} value={item}>{t(item)}{index ? " (" + (result.counts.get(item) ?? 0) + ")" : ""}</option>)}
        </select>
        <button type="button" onClick={reset}>{t("Reset")}</button>
      </form>
      <p role="status">{failed ? t("Search is unavailable.") : !index ? t("Loading…") : locale !== "en" ? (result.total ? t("Results") + " · " + result.total.toLocaleString(locale) + " · " + result.page + "/" + result.pages : t("No results")) : !result.total ? "No results. Try another title or category." :
        result.total + (result.total === 1 ? " result" : " results") + " · Page " + result.page + " of " + result.pages}</p>
      {galleryUnavailable && <p role="status">{t("Gallery images could not be loaded.")}</p>}
      {(failed || galleryUnavailable) && <button type="button" onClick={retry}>{t("Retry")}</button>}
      <ul>
        {result.rows.map((entry, i) => (
          <li key={entry.href}>
            <a href={entry.href} ref={i ? undefined : first}>
              <strong>{entry.section === "Pages" ? t(entry.title) : entry.title}</strong>
              <span>{t(entry.section)}{entry.detail && " · " + (entry.section === "Pages" ? t(entry.detail) : entry.detail)}</span>
            </a>
          </li>
        ))}
      </ul>
      {result.pages > 1 && (
        <div className="search-row">
          <button type="button" disabled={result.page === 1} onClick={() => paginate(result.page - 1)}>{t("Previous")}</button>
          <button type="button" disabled={result.page === result.pages} onClick={() => paginate(result.page + 1)}>{t("Next")}</button>
        </div>
      )}
    </dialog>
  );
}
