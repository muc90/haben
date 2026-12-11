// Nachweis der Annahme eines Angebots: eine Seite A4, nur Fakten. Daten: nachweisEingaben aus nachweis.ts, dazu `unterschrift`
// (Pfad des Bildes, das nachweis.ts mitgibt, oder none). Leere Texte lassen ihre Zeile weg.
#let d = json.decode(sys.inputs.data)
#let grau = rgb("#5b6470")
#let linie = rgb("#c9ced6")

#set page(paper: "a4", margin: (x: 2.2cm, top: 2.4cm, bottom: 2.2cm), footer: context [
  #set text(size: 8pt, fill: grau)
  Nachweis der Annahme · Angebot #d.nummer
])
#set text(font: "Figtree", size: 10pt, lang: "de")
#set par(leading: 0.6em)

#text(size: 8.5pt, fill: grau, weight: "medium", tracking: 0.04em)[ANGEBOT #d.nummer]
#v(-0.4em)
#text(size: 20pt, weight: "semibold")[Nachweis der Annahme]
#v(0.2em)
#line(length: 100%, stroke: 0.6pt + linie)
#v(0.4em)

#let zeile(name, wert) = if wert != "" { (text(fill: grau)[#name], [#wert]) } else { () }

#grid(
  columns: (5.2cm, 1fr),
  column-gutter: 1em,
  row-gutter: 0.9em,
  ..zeile("Angebot", d.nummer),
  ..zeile("Angenommen von", d.name),
  ..zeile("Zeitpunkt", d.angenommenAm),
  ..zeile("Weg", d.weg),
  ..zeile("IP-Adresse", d.ip),
  ..zeile("Beginn vor Ablauf der Widerrufsfrist", d.widerruf),
  ..zeile("Gewählte Zusatzleistungen", d.optionen),
  ..zeile("Festpreis", d.festpreis),
  ..zeile("Gültigkeit", d.ablauf),
  ..zeile("Gewählter Termin", d.termin),
  ..zeile("SHA-256 des Angebots-PDF", text(size: 8.5pt, font: "Figtree")[#d.sha256]),
  ..(if d.link != "" { zeile("Ihr Auftrag online", text(size: 8.5pt)[#d.link]) } else { () }),
)

#v(1.6em)
#if d.unterschrift != none [
  #text(fill: grau)[Unterschrift]
  #v(0.2em)
  #block(stroke: 0.6pt + linie, inset: 8pt, radius: 3pt)[
    #image(d.unterschrift, height: 3cm, fit: "contain")
  ]
]
