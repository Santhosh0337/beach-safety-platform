import type { ReactNode } from 'react';

/**
 * Ocean banner shared by the visitor hero and the authority dashboard header, so both belong to the
 * same visual family. The artwork is an original, theme-aware SVG illustration: no photo licence,
 * no image download.
 */
export function OceanBanner({
  children,
  labelledBy,
  className,
}: {
  children: ReactNode;
  labelledBy?: string;
  className?: string;
}) {
  return (
    <section className={className ? `ds-banner ${className}` : 'ds-banner'} aria-labelledby={labelledBy}>
      <svg
        className="ds-banner__scene"
        viewBox="0 0 520 220"
        preserveAspectRatio="xMaxYMax slice"
        aria-hidden="true"
        focusable="false"
      >
        <circle className="ds-scene__sun" cx="400" cy="62" r="34" />
        <circle className="ds-scene__halo" cx="400" cy="62" r="54" />
        <path className="ds-scene__wave1" d="M0 120c60-18 100 14 170 0s110-22 180-4 120 18 170 0V220H0z" />
        <path className="ds-scene__wave2" d="M0 146c70-16 110 12 180 0s120-18 190 0 110 14 150-2V220H0z" />
        <path className="ds-scene__wave3" d="M0 172c80-14 120 10 200 0s130-14 200 2 90 8 120-2V220H0z" />
        <path className="ds-scene__sand" d="M0 196c90-10 160-6 260 2s180 6 260-6V220H0z" />
      </svg>
      <div className="ds-banner__body">{children}</div>
    </section>
  );
}
