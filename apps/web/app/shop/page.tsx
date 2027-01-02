import type { Metadata } from "next";
import { ComingSoon } from "@/components/public-pages/ComingSoon";
import { BodyPageMarker } from "@/components/public-pages/BodyPageMarker";
import styles from "./shop.module.css";

export const metadata: Metadata = {
  title: "Mochirii Cosmetics · Coming Soon",
  description: "The Mochirii Cosmetics store is coming soon.",
  alternates: { canonical: "/shop" },
  robots: { index: false, follow: true },
  openGraph: null,
  twitter: null,
};

export default function ShopPage() {
  return (
    <>
      <BodyPageMarker page="shop" />
      <main className={`page-main guild-arrival-page ${styles.shop}`} id="main">
        <div className="container">
          <ComingSoon title="Mochirii Cosmetics" description="The Mochirii Cosmetics store is coming soon." />
        </div>
      </main>
    </>
  );
}
