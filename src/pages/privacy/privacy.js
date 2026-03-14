import React, { useEffect } from "react";
import AOS from "aos";
import "aos/dist/aos.css";
import "./privacypage.css";

export default function PrivacyPage() {
  useEffect(() => {
    AOS.init({ duration: 900, easing: "ease-in-out", once: true });
    document.body.classList.add('legal-body');
    return () => document.body.classList.remove('legal-body');
  }, []);

  const effectiveDate = "February 10, 2026"; // change anytime

  return (
    <div className="legal-page">
      <div className="legal-shell">
        <header className="legal-header" data-aos="fade-up">
          <p className="legal-kicker">GhostCache</p>
          <h1 className="legal-title">Privacy Policy</h1>
          <p className="legal-subtitle">
            Effective date: <span className="legal-chip">{effectiveDate}</span>
          </p>
        </header>

        <main className="legal-content" data-aos="fade-up" data-aos-delay="120">
          <section className="legal-card">
            <h2>1. Overview</h2>
            <p>
              GhostCache LLC (“GhostCache”, “we”, “our”) operates the ghostcache.app
              website and related services. This Privacy Policy explains
              what we collect, why we collect it, and how we handle it.
            </p>
          </section>

          <section className="legal-card">
            <h2>2. Information we collect</h2>
            <ul>
              <li><strong>Account information:</strong> email, profile details you provide.</li>
              <li><strong>User content:</strong> posts, messages, uploads, and metadata you submit through the Service.</li>
              <li><strong>Usage data:</strong> basic logs such as timestamps, pages/actions, and device/browser info.</li>
              <li><strong>Payment data:</strong> payments are processed by Stripe; we do not store full card numbers.</li>
            </ul>
          </section>

          <section className="legal-card">
            <h2>3. How we use information</h2>
            <ul>
              <li>Provide, operate, and maintain the Service.</li>
              <li>Authenticate users and secure sessions.</li>
              <li>Improve reliability, performance, and user experience.</li>
              <li>Detect, prevent, and respond to abuse or fraud.</li>
              <li>Communicate updates about your account and the Service.</li>
            </ul>
          </section>

          <section className="legal-card">
            <h2>4. Cookies, sessions, and caching</h2>
            <p>
              We use session tokens and caching mechanisms to keep you signed in and
              improve performance. These may involve browser storage and server-side
              session stores.
            </p>
          </section>

          <section className="legal-card">
            <h2>5. Sharing & third parties</h2>
            <p>
              We share information only as needed to provide the Service, such as with
              infrastructure providers and payment processors.
            </p>
            <ul>
              <li><strong>Stripe:</strong> payment processing and subscription management.</li>
              <li><strong>Hosting/infra providers:</strong> to run the Service and store data.</li>
            </ul>
          </section>

          <section className="legal-card">
            <h2>6. Data retention</h2>
            <p>
              We retain personal information as long as needed to operate the Service,
              comply with legal obligations, resolve disputes, and enforce agreements.
            </p>
          </section>

          <section className="legal-card">
            <h2>7. Your choices</h2>
            <ul>
              <li>You can update certain profile details in your account settings (where available).</li>
              <li>You can delete your account at anytime.</li>
            </ul>
          </section>

          <section className="legal-card">
            <h2>8. Security</h2>
            <p>
              We use reasonable technical and organizational measures designed to protect
              information. No method of transmission or storage is 100% secure.
            </p>
          </section>

          <section className="legal-card">
            <h2>9. Changes to this policy</h2>
            <p>
              We may update this policy periodically. We’ll revise the effective date above
              when we do.
            </p>
          </section>

          <section className="legal-card legal-footer">
            <h2>10. Contact</h2>
            <p>
              GhostCache LLC<br />
              Email: <a href="mailto:support@ghostcache.app">support@ghostcache.app</a>
            </p>
          </section>
        </main>
      </div>
    </div>
  );
}
