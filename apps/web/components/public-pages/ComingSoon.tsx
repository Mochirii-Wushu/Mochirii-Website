import Image from "next/image";
import Link from "next/link";
import { Phrase } from "@/components/locale/Locale";
import "@/app/styles/guild-arrival.css";

type Props = {
  title: string;
  description: string;
  brand?: string;
};

export function ComingSoon({ title, description, brand = "Mōchirīī Guild" }: Props) {
  return (
    <section className="guild-arrival" aria-labelledby="arrival-title">
      <div className="guild-arrival__scene">
        <Image src="/assets/img/mochi-pets/gate-arrival.webp" alt="" fill preload
          sizes="(max-width: 760px) 100vw, (max-width: 1200px) 40vw, 460px" />
      </div>
      <div className="guild-arrival__copy">
        <div className="guild-arrival__brand">
          <Image src="/assets/img/brand/emblem.webp" alt="" width={52} height={52} />
          <span>{brand}</span>
        </div>
        <p className="guild-arrival__status"><Phrase id="Coming Soon" /></p>
        <h1 id="arrival-title">{title}</h1>
        <p className="guild-arrival__description"><Phrase id={description} /></p>
        <Link className="guild-arrival__home" href="/" prefetch={false}>
          <Phrase id="Return to Mōchirīī" />
        </Link>
      </div>
    </section>
  );
}
