import { VisitorIcon } from './visitorIcons';
import type { VisitorIconName } from './visitorIcons';

function EmptyCard({ id, icon, title, message, detail }: { id: string; icon: VisitorIconName; title: string; message: string; detail: string }) {
  return (
    <section className="vs-card" aria-labelledby={id}>
      <header className="vs-card__head">
        <div className="vs-card__titles">
          <span className="vs-card__icon">
            <VisitorIcon name={icon} size={20} />
          </span>
          <h3 id={id} className="vs-card__title">
            {title}
          </h3>
        </div>
      </header>
      <div className="vs-empty">
        <p className="vs-empty__title">{message}</p>
        <p className="vs-empty__text">{detail}</p>
      </div>
    </section>
  );
}

/**
 * Verified hazards, official advisories and facilities. No source of such records is connected in
 * this prototype, so each card says so plainly. An empty card is never a statement that the beach is
 * safe, and unverified visitor reports are never listed here.
 */
export function VerifiedInfoPanels({ beachName }: { beachName: string }) {
  return (
    <>
      <div className="vs-info-grid">
        <EmptyCard
          id="vs-hazards"
          icon="warning"
          title="Verified known hazards"
          message="No verified hazard information available."
          detail={`No verified hazard records are connected for ${beachName}. This is not a sign that the beach is free of hazards.`}
        />
        <EmptyCard
          id="vs-advisories"
          icon="bell"
          title="Official advisories"
          message="No official advisories available."
          detail="No advisory source is connected in this prototype. Check posted notices and local authorities."
        />
        <EmptyCard
          id="vs-facilities"
          icon="facility"
          title="Beach facilities"
          message="No verified facility information available."
          detail="Facilities have not been recorded for this beach, so none are listed rather than guessed."
        />
      </div>
      <p className="vs-info-note">
        Visitor reports are <strong>unverified</strong> and are never listed under verified hazards.
      </p>
    </>
  );
}
