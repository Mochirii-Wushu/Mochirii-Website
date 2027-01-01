import type { Metadata } from "next";
import Link from "next/link";
import { BodyPageMarker } from "@/components/public-pages/BodyPageMarker";
import styles from "./shop.module.css";

export const metadata: Metadata = {
  title: "Shop | Coming Soon",
  description: "Coming Soon",
  alternates: { canonical: "/shop" },
  robots: { index: false, follow: true },
  openGraph: null,
  twitter: null,
};

export default function ShopPage() {
  return (
    <>
      <BodyPageMarker page="shop" />
      <main className={`page-main ${styles.shop}`} id="main">
        <div className="container">
          <div className={`glass-card glass-card--strong glass-pad center-stack ${styles.panel}`}>
            <p className="kicker">Shop</p>
            <h1 className="display-title">Coming Soon</h1>
            <Link className="hero-cta hero-cta--primary" href="/" prefetch={false}>
              Return to the guild
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
