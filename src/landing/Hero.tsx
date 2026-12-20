import { OceanWaves } from '../components/ocean/OceanWaves';

export function Hero() {
  return (
    <section id="top" className="bs-hero" aria-labelledby="hero-title">
      <OceanWaves />
      <div className="bs-hero__shade" aria-hidden="true" />
      <div className="bs-hero__vignette" aria-hidden="true" />

      <div className="bs-container bs-hero__content">
        <p className="bs-label bs-hero__eyebrow">INDIA · ONE PLATFORM FOR THE COASTLINE</p>
        <h1 id="hero-title" className="bs-h-display">
          <span className="bs-line">Safer beaches.</span>
          <span className="bs-line">Smarter coastal awareness.</span>
        </h1>
        <p className="bs-body-lg bs-hero__lead">
          Alai is a coastal safety intelligence prototype for visitors and coastal authorities across
          India: modelled sea conditions, beach-zone information and hazard reports, explained in plain terms.
        </p>
        <div className="bs-actions">
          <a className="bs-btn bs-btn--primary" href="/tourist#beaches">
            Explore beaches
          </a>
          <a className="bs-btn bs-btn--secondary" href="#platform">
            Explore platform
          </a>
          <a className="bs-btn bs-btn--secondary" href="#roles">
            View roles
          </a>
        </div>
      </div>

    </section>
  );
}
