import { type Ref, useCallback, useEffect, useId, useImperativeHandle, useRef, useState } from "react";
import type SignaturePad from "signature_pad";
import { MAX_BREITE, MAX_HOEHE, MAX_UNTERSCHRIFT_ZEICHEN } from "../../lib/unterschrift.ts";

export type UnterschriftGriff = {
  /** Die Unterschrift als PNG-Data-URL; null, wenn nichts gezeichnet ist oder sie auch verkleinert zu groß bleibt */
  dataUrl(): string | null;
  leer(): boolean;
  /** Blick und Fokus auf das Feld, wenn die Unterschrift fehlt */
  zeigen(): void;
};

/** Ab dieser Breite ist das Feld von Anfang an groß (wie das Raster der Seite) */
const BREIT = "(min-width: 1040px)";

/** Zeichenfläche passend zur Größe auf dem Bildschirm; die Striche werden aus toData() neu gezeichnet */
function anpassen(canvas: HTMLCanvasElement, pad: SignaturePad): void {
  const r = canvas.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const dpr = Math.max(window.devicePixelRatio || 1, 1);
  const breite = Math.round(r.width * dpr);
  const hoehe = Math.round(r.height * dpr);
  if (canvas.width === breite && canvas.height === hoehe) return;
  const striche = pad.toData();
  canvas.width = breite;
  canvas.height = hoehe;
  canvas.getContext("2d")?.scale(dpr, dpr);
  pad.clear();
  if (striche.length > 0) pad.fromData(striche);
}

/**
 * PNG der Unterschrift. Mehr Pixel, als der Server annimmt (hohe Pixeldichte, große Schrift), oder zu groß für die Datenbank: dann
 * in einfacher Auflösung, höchstens 2000 × 1000 Pixel.
 */
function alsPng(canvas: HTMLCanvasElement, pad: SignaturePad): string | null {
  if (canvas.width <= MAX_BREITE && canvas.height <= MAX_HOEHE) {
    const url = pad.toDataURL("image/png");
    if (url.length <= MAX_UNTERSCHRIFT_ZEICHEN) return url;
  }
  const r = canvas.getBoundingClientRect();
  const faktor = Math.min(1, MAX_BREITE / r.width, MAX_HOEHE / r.height);
  const klein = document.createElement("canvas");
  klein.width = Math.max(1, Math.floor(r.width * faktor));
  klein.height = Math.max(1, Math.floor(r.height * faktor));
  klein.getContext("2d")?.drawImage(canvas, 0, 0, klein.width, klein.height);
  const kleiner = klein.toDataURL("image/png");
  return kleiner.length <= MAX_UNTERSCHRIFT_ZEICHEN ? kleiner : null;
}

/**
 * Unterschriftsfeld mit signature_pad (Finger, Stift, Maus). Am Desktop von Anfang an groß; am Handy klein, bis es angetippt wird:
 * Erst dann wird gezeichnet, vorher lässt es die Seite scrollen (touch-action pan-y). „Neu unterschreiben“ steht im Feld, sobald
 * etwas gezeichnet ist. Mit der Tastatur erreichbar; der Hinweis sagt, dass Unterschreiben eine Zeigereingabe braucht.
 */
export function Unterschrift(props: { griff: Ref<UnterschriftGriff>; fehlerId?: string; onGezeichnet: (gezeichnet: boolean) => void }) {
  const { onGezeichnet } = props;
  const feld = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const pad = useRef<SignaturePad | null>(null);
  const [offen, setOffen] = useState(false);
  // Für das Laden von signature_pad: Wurde das Feld schon geöffnet, bevor es da war?
  const offenJetzt = useRef(false);
  const [maus, setMaus] = useState(false);
  const [gezeichnet, setGezeichnet] = useState(false);
  const [tastatur, setTastatur] = useState(false);
  const hinweisId = useId();

  useEffect(() => {
    if (window.matchMedia(BREIT).matches) {
      offenJetzt.current = true;
      setOffen(true);
    }
    setMaus(window.matchMedia("(pointer: fine)").matches);
    let vorbei = false;
    let beobachter: ResizeObserver | null = null;
    // Erst im Browser laden: signature_pad braucht ein Canvas, und die Seite rendert zuerst auf dem Server
    void import("signature_pad").then(({ default: Pad }) => {
      const c = canvas.current;
      if (vorbei || !c) return;
      const p = new Pad(c, { penColor: "#13222e", minWidth: 0.8, maxWidth: 2.6 });
      p.addEventListener("endStroke", () => {
        setGezeichnet(!p.isEmpty());
        onGezeichnet(!p.isEmpty());
      });
      pad.current = p;
      if (!offenJetzt.current) p.off();
      anpassen(c, p);
      beobachter = new ResizeObserver(() => anpassen(c, p));
      beobachter.observe(c);
    });
    return () => {
      vorbei = true;
      beobachter?.disconnect();
      pad.current?.off();
      pad.current = null;
    };
  }, [onGezeichnet]);

  const oeffnen = useCallback(() => {
    if (offen) return;
    offenJetzt.current = true;
    setOffen(true);
    pad.current?.on();
  }, [offen]);

  const neu = () => {
    pad.current?.clear();
    setGezeichnet(false);
    onGezeichnet(false);
  };

  useImperativeHandle(props.griff, () => ({
    dataUrl: () => (canvas.current && pad.current && !pad.current.isEmpty() ? alsPng(canvas.current, pad.current) : null),
    leer: () => !pad.current || pad.current.isEmpty(),
    zeigen: () => {
      feld.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      canvas.current?.focus({ preventScroll: true });
    },
  }));

  const tipp = tastatur
    ? "Zum Unterschreiben brauchen Sie Maus, Finger oder Stift."
    : offen
      ? maus
        ? "Mit der Maus unterschreiben"
        : "Mit dem Finger unterschreiben"
      : maus
        ? "Hier klicken und unterschreiben"
        : "Hier antippen und unterschreiben";

  return (
    <div ref={feld} className={offen ? "unterschrift offen" : "unterschrift"}>
      <canvas
        ref={canvas}
        role="img"
        aria-label="Unterschriftsfeld"
        aria-describedby={[hinweisId, props.fehlerId].filter(Boolean).join(" ")}
        tabIndex={0}
        onClick={oeffnen}
        onFocus={(e) => setTastatur(e.currentTarget.matches(":focus-visible"))}
        onBlur={() => setTastatur(false)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            oeffnen();
          }
        }}
      />
      <svg className="kreuz" viewBox="0 0 12 12" aria-hidden="true">
        <path d="M2 2l8 8M10 2l-8 8" />
      </svg>
      <span id={hinweisId} className={gezeichnet && !tastatur ? "tipp weg" : "tipp"}>
        {tipp}
      </span>
      {gezeichnet ? (
        <button type="button" className="sign-neu" onClick={neu}>
          Neu unterschreiben
        </button>
      ) : null}
    </div>
  );
}
