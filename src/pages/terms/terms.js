import React, { useEffect } from "react";
import AOS from "aos";
import "aos/dist/aos.css";
import "./termspage.css";

export default function TermsPage() {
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
          <h1 className="legal-title">Terms of Service</h1>
          <p className="legal-subtitle">
            Effective date: <span className="legal-chip">{effectiveDate}</span>
          </p>
        </header>

        <main className="legal-content" data-aos="fade-up" data-aos-delay="120">
          <section className="legal-card">
            <h2>1. Agreement</h2>
            <p>
              By accessing or using ghostcache.app (the “Service”), you agree to these
              Terms of Service (“Terms”). If you do not agree, do not use the Service.
            </p>
          </section>

          <section className="legal-card">
            <h2>2. Eligibility</h2>
            <p>
              You must be at least 13 years old (or the minimum age required in your
              jurisdiction).
            </p>
          </section>

          <section className="legal-card">
            <h2>3. Accounts & security</h2>
            <ul>
              <li>You are responsible for maintaining the confidentiality of your account.</li>
              <li>You agree not to share access in a way that compromises the Service.</li>
              <li>You must notify us if you suspect unauthorized access.</li>
            </ul>
          </section>

          <section className="legal-card">
            <h2>4. User content</h2>
            <p>
              You retain ownership of content you submit. You grant GhostCache LLC a
              limited license to host, store, transmit, and display that content solely
              for operating and improving the Service.
            </p>
          </section>

          <section className="legal-card">
            <h2>5. Acceptable use</h2>
            <p>You agree not to:</p>
            <ul>
              <li>Upload illegal, harmful, or abusive content.</li>
              <li>Attempt to break, probe, or exploit the Service or its APIs.</li>
              <li>Interfere with other users or overload the platform.</li>
              <li>Use automated scraping or bot activity without permission.</li>
            </ul>
          </section>

          <section className="legal-card">
            <h2>6. Subscriptions & payments</h2>
            <p>
              Premium features may require a paid subscription. Payments are processed by
              Stripe. Subscriptions renew automatically unless canceled. You can cancel
              anytime via your account or Stripe-managed portal where available.
            </p>
          </section>

          <section className="legal-card">
            <h2>7. Termination</h2>
            <p>
              We may suspend or terminate your access if you violate these Terms, pose a
              risk to the Service, or engage in abusive behavior.
            </p>
          </section>

          <section className="legal-card">
            <h2>8. Disclaimer</h2>
            <p>
              The Service is provided “as is” and “as available” without warranties of any
              kind, express or implied.
            </p>
          </section>

          <section className="legal-card">
            <h2>9. Limitation of liability</h2>
            <p>
              To the maximum extent permitted by law, GhostCache LLC will not be liable
              for indirect, incidental, special, consequential, or punitive damages, or
              any loss of profits or data arising from your use of the Service.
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
