"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { importNotes, isNumberField, matchNote, pageNames, pages, validNote, type Note, type Page } from "./jianghu-notes";

function Character() {
  const [character, setCharacter] = useState("");
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const uid = String(data.get("uid")).trim();
    const alias = String(data.get("alias")).normalize("NFC").trim();
    if (data.has("agree") && /^\d{1,24}$/u.test(uid) && alias && !/[\p{Cc}\p{Cf}]/u.test(alias)) {
      setCharacter(alias + " · SEA · " + uid);
      event.currentTarget.reset();
    }
  }
  return (
    <details>
      <summary>Optional SEA character</summary>
      <p role="status">{character ? "Self-reported · " + character : "No character linked. This does not verify a game account."}</p>
      {character && <button className="hero-cta" type="button" onClick={() => setCharacter("")}>Withdraw consent and unlink</button>}
      <form onSubmit={save} autoComplete="off">
        <label className="form-field">Character alias<input required name="alias" maxLength={32} pattern=".*\S.*" /></label>
        <label className="form-field">SEA UID<input required name="uid" inputMode="numeric" maxLength={24} pattern="[0-9]+" /></label>
        <label><input type="checkbox" name="agree" required /> Show my sample character here until I unlink or close this notebook.</label>
        <button className="hero-cta" type="submit">{character ? "Update character" : "Link sample character"}</button>
      </form>
    </details>
  );
}

function TimingDrill() {
  const timer = useRef<number | null>(null);
  const start = useRef(0);
  const [result, setResult] = useState("Start a trial, then press the same button when it says Deflect.");
  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); }, []);
  function step() {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
      setResult("Early press. Try again.");
    } else if (start.current) {
      setResult(Math.round(performance.now() - start.current) + " ms in this browser. Game timing may differ.");
      start.current = 0;
    } else {
      setResult("Wait for the cue.");
      timer.current = window.setTimeout(() => {
        timer.current = null;
        start.current = performance.now();
        setResult("Deflect");
      }, 1500 + Math.random() * 2000);
    }
  }
  return (
    <div>
      <p role="status">{result}</p>
      <button className="hero-cta" type="button" onClick={step}>
        {result === "Deflect" ? result : result === "Wait for the cue." ? "Waiting…" : "Start trial"}
      </button>
    </div>
  );
}

function eventTime(when: string, now: number) {
  const minutes = Math.ceil((Date.parse(when + "+08:00") - now) / 60000);
  return minutes > 0 ? "Starts in " + minutes + " min" : "Start time reached";
}

export default function JianghuCompanion() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [page, setPage] = useState<Page>("Route");
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const [message, setMessage] = useState("");
  const [edit, setEdit] = useState<Note | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!notes.some((n) => n.page === "Event")) return;
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, [notes]);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const note = {
      page, patch: String(data.get("patch")).trim(),
      fields: pages[page].map((_, i) => String(data.get("field" + i)).trim()),
      done: edit?.done ?? false, pinned: edit?.pinned ?? false,
    };
    if (!validNote(note)) return setMessage("Check the title, patch, format and counts. Successes cannot exceed trials.");
    if (!edit && notes.length >= 50) return setMessage("Keep up to 50 notes. Export and remove some first.");
    setNotes(edit ? notes.map((n) => n === edit ? note : n) : [note, ...notes]);
    setEdit(null);
    setNow(Date.now());
    setQuery("");
    event.currentTarget.reset();
    setMessage("Note saved in this notebook.");
  }

  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ format: "mochirii-notes-1", notes })], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "mochirii-notes.json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const shown = notes.filter((n) => (all || n.page === page) && matchNote(n, query))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned));
  return (
    <section className="auth-panel" aria-label="Jianghu Companion">
      <h3 className="section-title">Jianghu Companion</h3>
      <p>Private practice notebook · Use sample details only. Leaving, closing or refreshing clears this notebook. Export your notes to keep them. Your character is excluded.</p>
      <nav className="auth-actions" aria-label="Guild and game links">
        <a className="hero-cta" href="https://www.wherewindsmeetgame.com/map/en/" rel="noreferrer">Official map</a>
        <Link className="hero-cta" href="/events">Guild schedule</Link>
        <Link className="hero-cta" href="/gallery-submit">Submit artwork</Link>
        <Link className="hero-cta" href="/account/collection">My collection</Link>
      </nav>
      <Character />
      <label className="form-field">Notebook page
        <select value={page} onChange={(e) => { setPage(e.target.value as Page); setEdit(null); setMessage(""); setQuery(""); }}>
          {pageNames.map((name) => <option key={name}>{name}</option>)}
        </select>
      </label>
      {page === "Practice" && <TimingDrill />}
      {page === "Attempts" && <p>Track your own limit. Counts do not predict a reward.</p>}
      <form key={page + (edit ? notes.indexOf(edit) : "")} onSubmit={save} autoComplete="off">
        <label className="form-field">Patch or season<input required maxLength={40} name="patch" defaultValue={edit?.patch} /></label>
        {pages[page].map((name, i) => (
          <label className="form-field" key={name}>{name}
            <input required={i === 0 || isNumberField(page, i) || (i === 1 && ["Event", "Arena"].includes(page))}
              name={"field" + i} defaultValue={edit?.fields[i]} type={page === "Event" && i === 1 ? "datetime-local" : "text"}
              inputMode={isNumberField(page, i) ? "numeric" : "text"} maxLength={isNumberField(page, i) ? 6 : 180} />
          </label>
        ))}
        <button className="hero-cta" type="submit">{edit ? "Update note" : "Save note"}</button>
        {edit && <button className="hero-cta" type="button" onClick={() => setEdit(null)}>Cancel edit</button>}
      </form>
      <p role="status">{message}</p>
      <label className="form-field">Search by region, category or text
        <input type="search" value={query} maxLength={100} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <label><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Search all pages</label>
      <p role="status">{shown.length} shown · {notes.filter((n) => n.done).length} of {notes.length} complete</p>
      {shown.map((n) => {
        const replace = (next?: Note) => setNotes(notes.flatMap((item) => item !== n ? [item] : next ? [next] : []));
        return (
          <article className="glass-card glass-pad" key={notes.indexOf(n)} style={{ overflowWrap: "anywhere" }}>
            <h4>{n.fields[0]}</h4>
            <p>{n.page} · SEA · {n.patch} · Personal notes</p>
            {n.fields.map((v, i) => i && v ? <p key={i}>{pages[n.page][i]} · {v}</p> : null)}
            {n.page === "Event" && <p>{eventTime(n.fields[1], now)}</p>}
            {["Attempts", "Progression"].includes(n.page) && <p>{Math.max(0, Number(n.fields[2]) - Number(n.fields[1]))} remaining</p>}
            <div className="auth-actions">
              <label><input type="checkbox" checked={n.done} disabled={!!edit} onChange={() => replace({ ...n, done: !n.done })} /> Completed</label>
              <button className="hero-cta" type="button" disabled={!!edit} aria-pressed={n.pinned} onClick={() => replace({ ...n, pinned: !n.pinned })}>Bookmark</button>
              <button className="hero-cta" type="button" disabled={!!edit} onClick={() => { setPage(n.page); setEdit(n); setMessage("Edit the note above."); }}>Edit</button>
              <button className="hero-cta" type="button" disabled={!!edit} onClick={() => { if (window.confirm("Remove this note?")) replace(); }}>Remove</button>
            </div>
          </article>
        );
      })}
      <button className="hero-cta" type="button" disabled={!notes.length} onClick={download}>Export notes</button>
      <label className="form-field">Import your Mōchirīī notes (JSON, up to 256 KiB)
        <input type="file" accept=".json" disabled={!!edit} onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          try {
            if (file.size > 262144) throw Error();
            const records = importNotes(await file.text());
            if (records.length + notes.length > 50) throw Error();
            setNotes((current) => current.length + records.length <= 50 ? [...current, ...records] : current);
            setAll(true);
            setQuery("");
            setMessage("Imported notes. Review the list above.");
          } catch { setMessage("Use a Mōchirīī export with up to 50 notes in total."); }
        }} />
      </label>
    </section>
  );
}
