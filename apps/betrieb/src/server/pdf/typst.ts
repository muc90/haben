import { NodeCompiler } from "@myriaddreamin/typst-ts-node-compiler";
import italic from "./fonts/Figtree-Italic.ttf?inline";
import medium from "./fonts/Figtree-Medium.ttf?inline";
import regular from "./fonts/Figtree-Regular.ttf?inline";
import semiBold from "./fonts/Figtree-SemiBold.ttf?inline";

/**
 * Figtree als TTF (Typst liest kein WOFF2; die Dateien in styles/fonts sind für den Browser), mit Vite als Data-URL eingebettet:
 * der gebaute Server hat keinen Ordner src daneben. Lizenz: fonts/OFL-figtree.txt
 */
const SCHRIFTEN = [regular, medium, semiBold, italic].map((url) => Buffer.from(url.slice(url.indexOf(",") + 1), "base64"));

let compiler: NodeCompiler | undefined;

/** Ein Ordner, den es nicht gibt: Vorlagen sehen nur die Dateien, die `pdfBauen` ihnen mitgibt, nichts von der Platte */
const ARBEITSORDNER = "/betrieb-typst";

function getCompiler(): NodeCompiler {
  compiler ??= NodeCompiler.create({ workspace: ARBEITSORDNER, fontArgs: [{ fontBlobs: SCHRIFTEN }] });
  return compiler;
}

/**
 * Setzt eine Typst-Vorlage zu einem PDF. Die Vorlage liest ihre Daten mit `json.decode(sys.inputs.data)`; die Schrift ist Figtree.
 * `dateien` (etwa ein Bild) liest sie als `"/<name>"`; der Name sollte vom Inhalt abhängen, Typst merkt sich gelesene Dateien.
 * Dieselben Eingaben ergeben dasselbe PDF (fester Zeitstempel), Typst-Fehler werden mit ihrer Meldung geworfen.
 */
export async function pdfBauen(vorlage: string, daten: Record<string, unknown>, dateien: Record<string, Uint8Array> = {}): Promise<Uint8Array> {
  const typst = getCompiler();
  // Ohne await dazwischen: Kein anderer Aufruf sieht die Dateien dieses Aufrufs
  const pfade = Object.entries(dateien).map(([name, inhalt]) => {
    const pfad = `${ARBEITSORDNER}/${name}`;
    typst.mapShadow(pfad, Buffer.from(inhalt));
    return pfad;
  });
  let ergebnis: ReturnType<NodeCompiler["compile"]>;
  try {
    ergebnis = typst.compile({ mainFileContent: vorlage, inputs: { data: JSON.stringify(daten) } });
  } finally {
    for (const pfad of pfade) typst.unmapShadow(pfad);
  }
  const dokument = ergebnis.result;
  if (ergebnis.hasError() || !dokument) {
    const fehler = ergebnis.takeError();
    // Die Diagnose kann Text aus den Daten enthalten (Kundennamen, Notizen): nur ins Serverprotokoll, nicht in die Meldung
    console.error("Typst: PDF konnte nicht erzeugt werden", fehler ? typst.fetchDiagnostics(fehler) : []);
    throw new Error("Das PDF konnte nicht erzeugt werden.");
  }
  const pdf = typst.pdf(dokument, { creationTimestamp: 0 });
  typst.evictCache(10);
  return new Uint8Array(pdf.buffer, pdf.byteOffset, pdf.byteLength);
}
