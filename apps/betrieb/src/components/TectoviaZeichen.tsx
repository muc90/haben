/** Das Zeichen von Tectovia in der hellen Fassung (Quelle: tectovia-app/public/brand/tectovia-mark-inverse.svg); die Navigation ist in beiden Themen dunkel. Die Größe setzt das CSS (.tv-mark). */
export function TectoviaZeichen() {
  return (
    <svg className="tv-mark" viewBox="0 0 32 32" role="img" aria-label="Tectovia">
      <rect x="3" y="3" width="26" height="26" rx="5" fill="none" stroke="#F7F6F2" strokeWidth="2.4" />
      <path d="M16 3v26M3 16h26" stroke="#F7F6F2" strokeWidth="2.4" />
      <path d="M22.5 4.8C22.9 7.9 24.1 9.1 27.2 9.5 24.1 9.9 22.9 11.1 22.5 14.2 22.1 11.1 20.9 9.9 17.8 9.5 20.9 9.1 22.1 7.9 22.5 4.8Z" fill="#D9A05B" />
    </svg>
  );
}
