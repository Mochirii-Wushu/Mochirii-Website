import { useLanguage } from "@/components/locale/Locale";
import { useEffect, useRef, useState } from "react";
import { readOwnSubmission } from "@/lib/supabase/gallery-submissions";

export function SubmissionPreview({ id, title }: { id: string; title: string }) {
  const { t } = useLanguage();
  const canvas = useRef<HTMLCanvasElement>(null);
  const request = useRef<AbortController | null>(null);
  const [status, setStatus] = useState<"closed" | "loading" | "open" | "error">("closed");
  useEffect(() => () => request.current?.abort(), []);

  async function toggle() {
    request.current?.abort();
    const node = canvas.current;
    if (!node) return;
    node.width = 0;
    if (status === "open" || status === "loading") return setStatus("closed");
    const next = new AbortController();
    request.current = next;
    setStatus("loading");
    try {
      const file = await readOwnSubmission(id, next.signal);
      const image = await createImageBitmap(file);
      try {
        if (next.signal.aborted) return;
        const scale = Math.min(1, 960 / Math.max(image.width, image.height));
        node.width = Math.max(1, Math.round(image.width * scale));
        node.height = Math.max(1, Math.round(image.height * scale));
        const context = node.getContext("2d");
        if (!context) throw new Error();
        context.drawImage(image, 0, 0, node.width, node.height);
        setStatus("open");
      } finally {
        image.close();
      }
    } catch {
      if (!next.signal.aborted) setStatus("error");
    }
  }

  return (
    <div className="own-preview">
      <button className="hero-cta" type="button" aria-expanded={status === "open"} onClick={toggle}>
        {t(status === "open" ? "Hide preview" : status === "loading" ? "Cancel preview" : "Preview image")}
      </button>
      <span role="status">{status === "error" ? t("Preview unavailable.") : status === "loading" ? t("Loading…") : ""}</span>
      <canvas ref={canvas} role="img" aria-label={title} hidden={status !== "open"} />
    </div>
  );
}
