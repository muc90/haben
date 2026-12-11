// Anlage zum Angebot: Mengen und Maße je Leistung und Bereich, ohne Preise. Daten: AnlageDaten aus anlage.ts
#let d = json.decode(sys.inputs.data)
#let grau = rgb("#5b6470")
#let linie = rgb("#c9ced6")

#set page(paper: "a4", margin: (x: 2.2cm, top: 2.4cm, bottom: 2.2cm), footer: context [
  #set text(size: 8pt, fill: grau)
  #d.name #h(1fr) Seite #counter(page).display() von #counter(page).final().first()
])
#set text(font: "Figtree", size: 10pt, lang: "de")
#set par(leading: 0.6em)

#text(size: 8.5pt, fill: grau, weight: "medium", tracking: 0.04em)[ANLAGE ZUM ANGEBOT]
#v(-0.4em)
#text(size: 20pt, weight: "semibold")[#if d.nummer != none [Angebot #d.nummer] else [Entwurf]]
#v(0.2em)
#grid(
  columns: (auto, 1fr),
  column-gutter: 1em,
  row-gutter: 0.45em,
  text(fill: grau)[Kunde], [#d.name],
  text(fill: grau)[Einsatzort], [#d.einsatzort],
)
#v(0.6em)
Die Aufstellung nennt Mengen und Maße je Leistung und Bereich. Sie ist Grundlage des Festpreises; Preise stehen im Angebot.

#for leistung in d.leistungen [
  #v(1.2em)
  #block(breakable: false)[
    #grid(
      columns: (1fr, auto),
      text(size: 13pt, weight: "semibold")[#leistung.titel],
      text(weight: "medium")[Gesamt #leistung.gesamt],
    )
    #v(-0.3em)
    #line(length: 100%, stroke: 0.6pt + linie)
  ]
  #table(
    columns: (1fr, auto, auto),
    align: (left, left, right),
    stroke: (x: none, y: 0.4pt + linie),
    inset: (x: 5pt, y: 6pt),
    ..for bereich in leistung.bereiche {
      (
        table.cell(colspan: 3, fill: rgb("#f1f3f6"), stroke: none)[
          #text(weight: "semibold")[#bereich.name]#if bereich.ebene != none [ #text(fill: grau)[· #bereich.ebene]]
          #if bereich.notiz != none [#linebreak()#text(size: 9pt, style: "italic", fill: grau)[#bereich.notiz]]
        ],
        ..for position in bereich.positionen {
          (
            [#position.text],
            if position.mass != none { text(fill: grau)[#position.mass] } else { [] },
            text(weight: "medium")[#position.menge],
          )
        },
      )
    },
  )
]
