// Tectovia: eingebautes Layout „Klar“ (Fassung Standard, Kerndaten mit Linie) ohne Linien in der Positionstabelle;
// Kopf der Tabelle und Gesamtbetrag grau hinterlegt, „Summe <Gruppe>“ rechtsbündig vor dem Betrag. Geändert: Aufruf ganz unten,
// „gegliedert“ und die Zeilen in „positionen“.
// Grundlage: Download aus Haben, Feldvertrag v1.
// Eingebautes Layout „Klar“ aus Haben (Fassung: Standard, Kerndaten: Mit Linie), als Grundlage für ein eigenes Layout
// Klar: das Standardlayout (#113). Ruhige serifenlose Schrift (Vorgabe Inter), Infoblock als Tabelle mit feinen Linien,
// die Akzentfarbe nur als Linie unter dem Tabellenkopf und über dem Gesamtbetrag. Nach DIN 5008 Form B.
// Aus layout-basis.typ: gemeinsamer Unterbau der eingebauten Layouts
// Gemeinsamer Unterbau der eingebauten Layouts (#113): Seite nach DIN 5008 Form B, Fuß, Anschriftfeld, Infoblock,
// Positionen, Summen und Abschluss. Jedes Layout setzt darauf seinen Stil; die Daten kommen fertig formatiert als JSON über
// sys.inputs.data (Feldvertrag v1, packages/dokumente/src/layout-schema.ts). Hier wird nichts berechnet.

// Aus entwurf.typ
// Gemeinsame Teile für Entwürfe (Issue #342). Die Texte kommen fertig formatiert aus den Daten.

// Großes „ENTWURF“ quer über jede Seite. Als Vordergrund der Seite liegt es über Inhalt, Hintergrund und Briefpapier,
// keine Gestaltung kann es verdecken. Grau mit 15 % Deckung hält den Inhalt lesbar; auffälliger wäre Rot,
// etwa rgb(200, 30, 30, 45).
#let entwurf-vermerk(wort) = if wort != none {
  place(center + horizon, rotate(-45deg, text(font: "IBM Plex Sans SmBld", size: 110pt, fill: rgb(0, 0, 0, 38), wort)))
}

// GiroCode unter der Zahlungsaufforderung. Im Entwurf steht an seiner Stelle ein gestrichelter Platzhalter gleicher
// Größe: Umbruch und Abstände wie im endgültigen PDF, aber nichts, womit jemand einen Entwurf bezahlt.
#let girocode-feld(d, muted) = {
  let qr = d.at("qr", default: none)
  let platzhalter = d.at("qrPlaceholder", default: none)
  if qr == none and platzhalter == none { return none }
  box(width: 24mm, {
    if qr != none {
      image(bytes(qr), format: "svg", width: 24mm, alt: "GiroCode")
    } else {
      rect(
        width: 24mm,
        height: 24mm,
        inset: 2mm,
        stroke: (paint: muted, thickness: 0.5pt, dash: "dashed"),
        align(center + horizon, text(size: 6.5pt, fill: muted, platzhalter)),
      )
    }
    v(1mm)
    align(center, text(size: 6.5pt, fill: muted)[GiroCode])
  })
}
// Aus footer-format.typ
// Ein Wort, das nicht in die Spalte passt, bricht zuerst nach @, Punkt, / und - um (Teile); Typst bricht sonst nicht innerhalb
// eines Worts, es liefe in die Nachbarspalte. Nur ein Teil, der allein nicht passt, bekommt hinter jedem Zeichen eine
// Umbruchstelle (U+200B). Wörter, die passen, bleiben unverändert, damit Kopieren und Suchen im PDF sie finden.
#let trenner = ("@", ".", "/", "-")

// Breite von Zeichen in ihren tatsächlichen Schnitten, auch wenn nur ein Teil des Worts ausgezeichnet ist
#let schnitt-breite(zeichen, laeufe, run-style) = {
  let stuecke = ()
  for (z, run) in zeichen.zip(laeufe) {
    if stuecke.len() > 0 and stuecke.at(-1).run == run { stuecke.at(-1).text += z } else { stuecke.push((run: run, text: z)) }
  }
  if stuecke.len() == 0 { 0pt } else { measure(stuecke.map(s => run-style(s.run, text(s.text))).join()).width }
}

// Die Zeichen eines Worts in Teile, die jeweils mit einem Trenner enden (der letzte Teil endet mit dem Wort)
#let wortteile(zeichen) = {
  let teile = ((),)
  for z in zeichen {
    teile.at(-1).push(z)
    if z in trenner { teile.push(()) }
  }
  teile.filter(teil => teil.len() > 0)
}

// Je Zeichen des Worts: Umbruchstelle dahinter?
#let wortmarken(zeichen, laeufe, breite, run-style) = {
  let von(i) = calc.min(i, laeufe.len())
  if zeichen.len() == 0 or schnitt-breite(zeichen, laeufe, run-style) <= breite { return zeichen.map(_ => false) }
  let teile = wortteile(zeichen)
  let anfang = 0
  let marken = ()
  for (i, teil) in teile.enumerate() {
    let passt = schnitt-breite(teil, laeufe.slice(von(anfang), von(anfang + teil.len())), run-style) <= breite
    // Passt ein Teil, genügt die Stelle hinter seinem Trenner; der letzte Teil endet am Wortende
    marken += teil.enumerate().map(((j, _)) => if passt { i < teile.len() - 1 and j == teil.len() - 1 } else { true })
    anfang += teil.len()
  }
  marken
}

#let footer-wrap(runs, breite, run-style) = {
  let je-zeichen = runs.map(run => run.text.clusters().map(_ => run)).flatten()
  let marken = ()
  let wortanfang = 0
  for wort in runs.map(run => run.text).join("").split(" ") {
    let zeichen = wort.clusters()
    let laeufe = je-zeichen.slice(calc.min(wortanfang, je-zeichen.len()), calc.min(wortanfang + zeichen.len(), je-zeichen.len()))
    marken += wortmarken(zeichen, laeufe, breite, run-style)
    marken.push(false)
    wortanfang += zeichen.len() + 1
  }
  let stelle = 0
  for run in runs {
    let zeichen = run.text.clusters()
    let start = stelle
    run-style(run, text(zeichen.enumerate().map(((i, z)) => if marken.at(start + i, default: false) { z + "\u{200B}" } else { z }).join("")))
    stelle += zeichen.len()
  }
}

// Ein Fußtext ohne Auszeichnungen (die Zeilen aus d.footer, die Registerangaben), mit denselben Umbruchstellen
#let umbrechbar(inhalt, breite) = footer-wrap(((text: inhalt, bold: false, italic: false, underline: false),), breite, (run, body) => body)

#let footer-layout-col(zeilen, breite, run-style) = context {
  let normal(runs) = footer-wrap(runs, breite, run-style)
  let labels = zeilen.filter(zeile => "label" in zeile)
  if labels.len() == 0 {
    zeilen.map(zeile => normal(zeile.runs)).join(linebreak())
  } else {
    let abstand = (0.5em).to-absolute()
    let label-breite = calc.min(
      (breite - abstand) / 2,
      calc.max(..labels.map(zeile => measure(zeile.label.map(run => run-style(run, text(run.text))).join()).width)),
    )
    let wert-breite = breite - label-breite - abstand
    let zellen = zeilen.map(zeile => if "label" in zeile {
      (footer-wrap(zeile.label, label-breite, run-style), footer-wrap(zeile.runs, wert-breite, run-style))
    } else {
      (grid.cell(colspan: 2, if zeile.runs.all(run => run.text == "") { box(height: 0.7em) } else { normal(zeile.runs) }),)
    }).flatten()
    grid(columns: (label-breite, wert-breite), column-gutter: abstand, row-gutter: 0.45em, align: top + left, ..zellen)
  }
}
// Aus text-bloecke.typ
// Absätze und Listen aus parseTextBlocks (packages/core, #1977). abschnitte setzt die Auszeichnungen eines Texts (formatted
// der Vorlage); ein Text ohne Liste setzt genau wie abschnitte allein. Eine Liste ist ein Raster: das Zeichen rechtsbündig in
// der Breite des längsten (9. und 10. untereinander), daneben der Text mit hängendem Einzug. Zwischen Absatz und Liste
// der Abstand zweier Zeilen, so stehen beide im selben Zeilenraster.
#let textbloecke(bloecke, abschnitte) = {
  for (i, teil) in bloecke.enumerate() {
    if teil.kind == "list" {
      // Am Rand des Texts der Abstand der Vorlage wie bei einem Absatz, zwischen zwei Blöcken der Zeilenabstand
      let rand(innen) = if innen { par.leading } else { auto }
      context block(above: rand(i > 0), below: rand(i + 1 < bloecke.len()), grid(
        columns: (auto, 1fr),
        column-gutter: 0.5em,
        row-gutter: par.leading,
        align: (right, left),
        ..teil.items.map(punkt => (punkt.marker, abschnitte(punkt.runs))).flatten(),
      ))
    } else {
      abschnitte(teil.runs)
      // Typst verwirft den letzten Umbruch eines Absatzes; so bleibt eine Leerzeile vor der Liste stehen
      if i + 1 < bloecke.len() { linebreak() }
    }
  }
}
// Aus angebot-zeile.typ
// Angebot (#358): Optionale und alternative Positionen zählen nicht zur Angebotssumme. Ihre Zellen stehen in der Farbe der
// Beschriftungen und kursiv, eine Alternative eingerückt unter ihrer Hauptposition, unter dem Betrag der Hinweis. Ohne
// `kind` (jede Rechnung, jede reguläre Position) bleibt die Zeile, wie sie ist.
// zeile: Zellen der Position; beschreibung: Index der Zelle mit der Bezeichnung; betrag: Index der Zelle mit dem Betrag,
// none ohne Preise (Lieferschein)
#let angebots-zeile(l, zeile, farbe, hinweis, beschreibung: 1, betrag: auto) = {
  let art = l.at("kind", default: none)
  if art == none { return zeile }
  let letzte = if betrag == auto { zeile.len() - 1 } else { betrag }
  zeile.enumerate().map(((i, zelle)) => {
    let gedaempft = text(fill: farbe, emph(zelle))
    if i == beschreibung and art == "alternative" { pad(left: 3mm, gedaempft) }
    else if i == letzte and hinweis != none { stack(spacing: 1mm, gedaempft, text(size: 0.8em, fill: farbe, hinweis)) }
    else { gedaempft }
  })
}
// Aus barrierefreiheit.typ
// Barrierefreiheit der Belege (#2399): Typst schreibt ein getaggtes PDF; Briefpapier, Falzmarken und Entwurfsvermerk
// stehen im Hinter- oder Vordergrund der Seite und sind damit schon Artefakte, die Screenreader überspringen. Titel und
// Logo setzen alle eingebauten Vorlagen hierüber, damit ein Screenreader den Titel als Überschrift findet und das Logo
// benennt.

// Sichtbarer Titel als Überschrift der Stufe 1 (Tag H1), nicht im Inhaltsverzeichnis und darum auch nicht unter den
// Lesezeichen des PDFs. Die Show-Regel nimmt Größe und Schnitt zurück, die Typst einer Überschrift gibt, und setzt die
// Abstände eines Absatzes: So steht der Titel genau da, wo er als Absatz stand. Typst rechnet die Abstände eines Absatzes
// in der Schrift, die all sein Text gemeinsam hat; steht der Titel allein, ist das seine groesse, sonst bleibt sie auto.
#let titel-h1(groesse: auto, inhalt) = context {
  let schnitt = text.weight
  let umgebung = text.size
  show heading: it => {
    set text(size: if groesse == auto { umgebung } else { groesse }, weight: schnitt)
    block(above: par.spacing, below: par.spacing, it.body)
  }
  heading(level: 1, outlined: false, inhalt)
}

// Logo mit dem Namen der Firma als Alternativtext, so hoch wie hoehe, aber höchstens so breit wie breite
#let logo-bild(datei, name, hoehe, breite) = context {
  let hoch = image(datei, height: hoehe, alt: name)
  if measure(hoch).width > breite { image(datei, width: breite, alt: name) } else { hoch }
}

#let d = json(bytes(sys.inputs.data))
#let legal = d.at("legal", default: none)
#let ink = rgb(d.palette.ink)
#let muted = rgb(d.palette.muted)
#let rule = rgb(d.palette.rule)
#let accent = rgb(d.accent)
// Helle Fläche in der Akzentfarbe, etwa hinter dem Gesamtbetrag
#let accent-soft = accent.lighten(88%)
#let look = d.at("look", default: (logoHeight: 18, logoWidth: 60, logoLeft: false, foldMarks: true, backgroundPages: "erste"))
// Optionen des Layouts, fest auf die heruntergeladene Variante; ein eigenes Layout bekommt look.options leer
#let optionen = (fassung: "standard", kerndaten: "linie")
#let option(name, standard) = optionen.at(name, default: standard)
#let font = d.at("font", default: (regular: "Inter", medium: "Inter", semibold: "Inter"))

#let medium(body) = text(font: font.medium, weight: 500, body)
#let semibold(body) = text(font: font.semibold, weight: 600, body)

// Auszeichnungen aus parseTextFormatting (packages/core)
#let run-style(run, inhalt) = {
  let body = inhalt
  if run.bold { body = semibold(body) }
  if run.italic { body = emph(body) }
  if run.underline { body = underline(body) }
  body
}
#let formatted(runs) = {
  for run in runs { run-style(run, text(run.text)) }
}

// Satzspiegel: 25 mm links, 20 mm rechts, Anschriftfeld und Infoblock nach DIN 5008 Form B
#let links = 25mm
#let rechts = 20mm
#let oben = 20mm
#let satzbreite = 210mm - links - rechts

#let footer-col(lines, breite) = {
  set text(size: 7pt, fill: muted)
  set par(leading: 0.45em)
  context lines.map(zeile => umbrechbar(zeile, breite)).join(linebreak())
}
#let footer-col-formatted(lines, breite) = {
  set text(size: 7pt, fill: muted)
  set par(leading: 0.45em)
  context lines.map(runs => footer-wrap(runs, breite, run-style)).join(linebreak())
}
// Unter den Spalten nur noch, wenn ein Layout es so will (legal-unten); die Basis setzt die Zeile im Fuß selbst (legal-zeile)
#let legal-foot = none

// Pflichtangaben als eine Zeile: Jede Angabe, die in die Breite passt, hält zusammen; umbrochen wird dann nur an einem
// Trenner, und der bleibt am Ende der Zeile
#let legal-text(breite) = {
  set text(size: 7pt, fill: muted)
  set par(leading: 0.45em)
  context legal.split(" · ").map(teil => if measure(text(teil)).width <= breite { teil.replace(" ", "\u{00A0}") } else { umbrechbar(teil, breite) }).join("\u{00A0}· ")
}

// Pflichtangaben als Zeile über die ganze Breite unter den Spalten, durch eine feine Linie abgesetzt. Umbrochen wird erst,
// wenn sie nicht in die Breite passt (legal-text). Ohne Linie über dem Fuß
// (etwa Modern) auch ohne Linie darunter, nur mit Abstand.
#let legal-zeile(linie: true, linie-farbe: rule) = {
  set block(spacing: 0pt)
  v(2.4mm)
  if linie { line(length: 100%, stroke: 0.25pt + linie-farbe); v(1.8mm) } else { v(0.6mm) }
  legal-text(satzbreite)
}

// Fuß: Spalten aus d.footer (oder d.footerFormatted), darunter die Angaben nach § 35a GmbHG; leer, wenn das Briefpapier ihn trägt
#let fuss(linie: true, linie-farbe: rule) = if d.footer.len() == 0 { none } else {
  let legal-als-zeile = legal != none and look.at("legalPosition", default: "layout") == "zeile"
  let legal-zeilen = if legal == none or legal-als-zeile { () } else { legal.split(" · ") }
  let spalten = d.footer.len() + if legal-zeilen.len() > 0 { 1 } else { 0 }
  let breite = (satzbreite - 6mm * (spalten - 1)) / spalten
  set block(spacing: 0pt)
  if linie { line(length: 100%, stroke: 0.4pt + linie-farbe) }
  v(3mm)
  grid(
    columns: range(spalten).map(_ => 1fr),
    column-gutter: 6mm,
    // Mit look.footerAlign „unten“ stehen die letzten Zeilen auf einer Linie (#2046)
    align: if look.at("footerAlign", default: "oben") == "unten" { bottom } else { top },
    ..if d.at("footerRows", default: none) != none { d.footerRows.map(zeilen => {
      set text(size: 7pt, fill: muted)
      set par(leading: 0.45em)
      footer-layout-col(zeilen, breite, run-style)
    }) } else if d.at("footerFormatted", default: none) != none {
      d.footerFormatted.map(zeilen => footer-col-formatted(zeilen, breite))
    } else { d.footer.map(zeilen => footer-col(zeilen, breite)) },
    ..if legal-zeilen.len() > 0 { (footer-col(legal-zeilen, breite),) },
  )
  if legal-als-zeile { legal-zeile(linie: linie, linie-farbe: linie-farbe) }
}

#let seitenzahl() = context {
  let total = counter(page).final().first()
  if total > 1 {
    v(2.5mm)
    let labels = d.at("labels", default: (page: ("Seite", "von", "")))
    align(right, text(size: 7pt, fill: muted)[#labels.page.at(0) #counter(page).display() #labels.page.at(1) #total#labels.page.at(2)])
  }
}

// Seite: Schrift, Briefpapier, Falz- und Lochmarken, Entwurfsvermerk, Fuß. hintergrund ist ein Stück Gestaltung des Layouts
// hinter allem außer dem Briefpapier (etwa eine Fläche in der Akzentfarbe); der untere Rand wächst mit dem Fuß.
#let seite(groesse: 9.5pt, leading: 0.55em, fuss-linie: true, fuss-farbe: rule, hintergrund: none, body) = {
  set document(title: d.docTitle, author: d.author)
  set text(font: font.regular, size: groesse, fill: ink, lang: "de", region: "de", number-type: "lining", number-width: "tabular")
  set par(leading: leading, spacing: 0.9em)
  let fuss-inhalt = fuss(linie: fuss-linie, linie-farbe: fuss-farbe)
  set page(
    paper: "a4",
    margin: (top: oben, bottom: 34mm, left: links, right: rechts),
    foreground: entwurf-vermerk(d.at("draft", default: none)),
    footer-descent: 10.2mm,
    background: context {
      let bild = d.at("background", default: none)
      if bild != none and (look.backgroundPages == "alle" or counter(page).get().first() == 1) {
        place(top + left, image(bild, width: 100%, height: 100%, fit: "cover"))
      } else if hintergrund != none {
        hintergrund
      }
      if look.foldMarks {
        place(top + left, dx: 4mm, dy: 105mm, line(length: 4mm, stroke: 0.4pt + rule))
        place(top + left, dx: 4mm, dy: 148.5mm, line(length: 6mm, stroke: 0.4pt + rule))
        place(top + left, dx: 4mm, dy: 210mm, line(length: 4mm, stroke: 0.4pt + rule))
      }
    },
    footer: { fuss-inhalt; seitenzahl() },
  )
  context {
    let hoehe(inhalt) = measure(block(width: satzbreite, inhalt)).height
    let pflicht = if legal-foot == none { 0mm } else { hoehe(legal-foot) }
    let rand = calc.max((34mm + pflicht).to-absolute(), hoehe(fuss-inhalt) + 5mm + 10.2mm + 3mm)
    set page(margin: (top: oben, bottom: rand, left: links, right: rechts))
    body
  }
}

// Logo oben im Briefkopf, Stelle und größte Maße aus dem Profil; dy verschiebt es etwa unter eine Kopffläche. „mitte“
// steht mittig auf dem Blatt, nicht im Satzspiegel; rand ist der rechte Rand der Seite, wo er vom üblichen abweicht.
// Mit unten steht die Unterkante des Logos so weit unter dy, bei jeder Größe; das Logo wächst dann nach oben
#let logo-stelle = look.at("logoPosition", default: if look.logoLeft { "links" } else { "rechts" })
#let logo(dy: 0mm, rand: rechts, unten: none) = if d.at("logo", default: none) != none {
  let ecke = if logo-stelle == "links" { left } else if logo-stelle == "mitte" { center } else { right }
  let dx = if logo-stelle == "mitte" { 105mm - (links + (210mm - links - rand) / 2) } else { 0mm }
  place(top + ecke, dx: dx, dy: dy, context {
    let bild = logo-bild(d.logo, d.author, look.logoHeight * 1mm, look.logoWidth * 1mm)
    if unten == none { bild } else { move(dy: unten - measure(bild).height, bild) }
  })
}

// Anschriftfeld 45 mm von oben, 85 × 45 mm ab 20 mm von links (DIN 5008 Form B); der Text steht wie Betreff und Tabelle
// auf der Fluchtlinie 25 mm, im Fenster bleibt links 5 mm Luft
#let anschrift(absender-farbe: muted, absender-linie: false) = place(top + left, dx: 0mm, dy: 45mm - oben, box(width: 80mm, height: 45mm, {
  set block(spacing: 0pt)
  box(height: 17.7mm, width: 80mm, align(bottom, pad(bottom: 2mm, {
    text(size: 7pt, fill: absender-farbe, d.senderLine)
    if absender-linie { v(1mm); line(length: 75mm, stroke: 0.4pt + rule) }
  })))
  set par(leading: 0.5em)
  d.recipient.join(linebreak())
}))

// Infoblock: Kerndaten rechts neben der Anschrift (ab 125 mm, Oberkante info-oben), Bezüge zweispaltig über die volle Breite unter
// dem Anschriftfeld. So verträgt jedes Layout jede Länge, auch alle Referenzen nach EN 16931.
// Kerndaten rechts, weitere Referenzen (group „referenz“: Auftrag, Lieferschein, Leitweg-ID …) darunter. Ohne Gruppen (ältere Daten)
// die ersten sechs rechts, der Rest darunter.
#let rechts-max = 6
// Oberkante des Infoblocks: auf Höhe der Absenderzeile im Anschriftfeld (DIN 5008 Form B sähe 50 mm vor, darüber
// stünde er höher als die Anschrift). Bis zum Betreff bei 98,46 mm bleibt Platz für etwa neun Zeilen
#let info-oben = 58mm
#let mit-gruppen = d.meta.any(m => m.at("group", default: none) != none)
#let info-rechts = if mit-gruppen { d.meta.filter(m => m.at("group", default: none) != "referenz") } else { d.meta.slice(0, calc.min(rechts-max, d.meta.len())) }
#let info-rest = if mit-gruppen { d.meta.filter(m => m.at("group", default: none) == "referenz") } else { d.meta.slice(calc.min(rechts-max, d.meta.len())) }

// Ein Zeitraum („01.09.2026 – 30.09.2026“) bricht nicht um; der Wert bekommt seine volle Breite, die Beschriftung den Rest
// Eine Zeile, die nicht in die Breite passt (etwa die IBAN in einer schmalen Randspalte), etwas kleiner statt umbrochen
#let einpassen(inhalt, breite, mindestens: 6pt) = context {
  let natuerlich = measure(inhalt).width
  if natuerlich <= breite { inhalt } else { text(size: calc.max(mindestens, text.size * (breite / natuerlich)), inhalt) }
}
// In der Randspalte stehen die Fußzeilenspalten untereinander. Bündige Werte (footerRows) haben dort keinen Platz nebeneinander:
// Die Beschriftung steht über dem Wert, im Stil der Angaben zum Beleg (beschriftung)
#let footer-sidebar-cols(breite, beschriftung, gestapelt: true) = {
  let normal(runs) = einpassen(formatted(runs), breite)
  if gestapelt and d.at("footerRows", default: none) != none {
    d.footerRows.map(zeilen => zeilen.map(zeile => if "label" in zeile {
      (einpassen(beschriftung(formatted(zeile.label)), breite), normal(zeile.runs))
    } else { (normal(zeile.runs),) }).flatten().join(linebreak()))
  } else if d.at("footerFormatted", default: none) != none {
    d.footerFormatted.map(zeilen => zeilen.map(normal).join(linebreak()))
  } else {
    d.footer.map(zeilen => zeilen.map(zeile => einpassen(zeile, breite)).join(linebreak()))
  }
}
// Fuß unten in der Randspalte; reicht der Platz unter den Angaben zum Beleg (meta ab meta-top) für die gestapelten bündigen
// Werte nicht, stehen Beschriftung und Wert in einer Zeile wie ohne „Werte bündig“
#let sidebar-footer(breite, fuss, meta, meta-top) = context {
  let gestapelt = box(width: breite, fuss(true))
  let platz = (297mm - 16mm - 4mm - meta-top).to-absolute() - measure(meta).height
  if d.at("footerRows", default: none) == none or measure(gestapelt).height <= platz { gestapelt } else { box(width: breite, fuss(false)) }
}
#let zusammen(wert) = wert.replace(" – ", "\u{00A0}–\u{00A0}")
// Beschriftung links, Wert rechtsbündig; passt ein Wert nur neben seine eigene Beschriftung, bekommt die Zeile die ganze
// Breite; passt er gar nicht daneben, steht er in einer eigenen Zeile darunter, statt sich in die Beschriftung zu schieben
#let info-zeilen(zeilen, label-farbe: muted, wert-gewicht: "regular", row-gutter: 2.2mm, column-gutter: 4mm) = layout(platz => {
  let wert(m) = if wert-gewicht == "medium" { medium(zusammen(m.value)) } else { zusammen(m.value) }
  let label(m) = text(fill: label-farbe, m.label)
  let label-breite = calc.max(0pt, ..zeilen.map(m => measure(label(m)).width))
  let zellen = ()
  for m in zeilen {
    let breite = measure(wert(m)).width
    if label-breite + column-gutter + breite <= platz.width {
      zellen.push(label(m))
      zellen.push(align(right, wert(m)))
    } else if measure(label(m)).width + column-gutter + breite <= platz.width {
      // Passt neben die eigene, kürzere Beschriftung (etwa ein langer Leistungszeitraum neben „Leistungsdatum“)
      zellen.push(grid.cell(colspan: 2, grid(columns: (auto, 1fr), column-gutter: column-gutter, label(m), align(right, wert(m)))))
    } else {
      zellen.push(grid.cell(colspan: 2, label(m)))
      zellen.push(grid.cell(colspan: 2, align(right, wert(m))))
    }
  }
  grid(columns: (auto, 1fr), column-gutter: column-gutter, row-gutter: row-gutter, ..zellen)
})

// Rechter Block an seiner Stelle, rechtsbündig mit Tabelle und Logo (bis 190 mm); rahmen umgibt ihn wahlweise (etwa ein Kasten oder eine Linie links)
#let infoblock(groesse: 8.5pt, label-farbe: muted, wert-gewicht: "regular", rahmen: none, dy: 0mm, breite: 210mm - rechts - 125mm) = place(
  top + left,
  dx: 125mm - links,
  dy: info-oben - oben + dy,
  box(width: breite, {
    set text(size: groesse)
    let inhalt = info-zeilen(info-rechts, label-farbe: label-farbe, wert-gewicht: wert-gewicht)
    if rahmen == none { inhalt } else { rahmen(inhalt) }
  }),
)

// Kerndaten zweispaltig, je Angabe Beschriftung über dem Wert; ein Wert, der nicht in die halbe Breite passt (etwa ein
// Leistungszeitraum), bekommt die ganze Breite. angabe(m) setzt eine Angabe, breite ist die Breite des Blocks.
#let info-zweispaltig(zeilen, angabe, breite: 210mm - rechts - 125mm, column-gutter: 5mm, row-gutter: 3.4mm) = context {
  let halb = (breite - column-gutter) / 2
  let zellen = ()
  let spalte = 0
  for m in zeilen {
    let inhalt = angabe(m)
    if measure(inhalt).width > halb {
      // Eine breite Angabe beginnt immer in einer neuen Zeile
      if spalte == 1 { zellen.push([]) }
      zellen.push(grid.cell(colspan: 2, inhalt))
      spalte = 0
    } else {
      zellen.push(inhalt)
      spalte = 1 - spalte
    }
  }
  grid(columns: (1fr, 1fr), column-gutter: column-gutter, row-gutter: row-gutter, ..zellen)
}

// Weitere Angaben im Fluss vor dem Betreff, zweispaltig; leer ohne
// rahmen umgibt den ganzen Block, spalte jede der beiden Spalten (etwa eine Linie davor wie beim Infoblock), trenner ist
// ein Strich zwischen den Spalten; innen ist der Abstand oben und unten, bis zu dem der Strich reicht (bis an einen Rahmen)
#let info-ueberlauf(groesse: 8.5pt, label-farbe: muted, ueberschrift: none, rahmen: none, spalte: none, trenner: none, innen: 0mm) = if info-rest.len() > 0 {
  set text(size: groesse)
  let haelfte = calc.ceil(info-rest.len() / 2)
  let inhalt = {
    if ueberschrift != none { ueberschrift; v(1.5mm) }
    grid(
      columns: (1fr, 1fr),
      column-gutter: if trenner == none { 10mm } else { 5mm },
      // Der Strich ist der linke Rand der zweiten Spalte und reicht so über die volle Höhe beider Spalten
      stroke: (x, y) => if trenner != none and x == 1 { (left: trenner) },
      inset: (x, y) => (top: innen, bottom: innen, left: if trenner != none and x == 1 { 5mm } else { 0pt }),
      ..(info-rest.slice(0, haelfte), info-rest.slice(haelfte)).map(teil => {
        let zeilen = info-zeilen(teil, label-farbe: label-farbe, row-gutter: 1.8mm)
        if spalte == none { zeilen } else { spalte(zeilen) }
      }),
    )
  }
  block(width: 100%, if rahmen == none { inhalt } else { rahmen(inhalt) })
  v(5mm)
}

// Angaben als Tabelle mit Gitter, Beschriftungen auf leichter Fläche (Strukturiert); paare: 2 setzt zwei Paare nebeneinander
#let info-tabelle(zeilen, paare: 1, stroke: 0.4pt + rule, flaeche: accent.lighten(94%), inset: (x: 1.8mm, y: 1.4mm)) = {
  let paar(m) = if m == none { ([], []) } else { (text(fill: muted, m.label), align(right, zusammen(m.value))) }
  let haelfte = calc.ceil(zeilen.len() / paare)
  let zellen = range(haelfte).map(i => range(paare).map(p => paar(zeilen.at(p * haelfte + i, default: none))).flatten()).flatten()
  // Text auf der Fluchtlinie, das Gitter steht wie bei den Positionen um inset.x davor
  pad(left: -inset.x, right: -inset.x, table(
    columns: range(paare).map(_ => (auto, 1fr)).flatten(),
    stroke: stroke,
    inset: inset,
    fill: (x, y) => if calc.even(x) { flaeche },
    ..zellen,
  ))
}

// Betreffzeile bei 98,46 mm von oben; davor wenn nötig der Überlauf des Infoblocks. ueber ist ein an info-oben gesetzter
// Block (etwa die Kerndaten); reicht er weiter hinunter, beginnt der Inhalt 5 mm darunter
#let bis-betreff(ueber: none) = context {
  let hoehe = if ueber == none { 0pt } else { measure(ueber).height }
  v(calc.max((98.46mm - oben).to-absolute(), (info-oben - oben + hoehe + 5mm).to-absolute()))
}

#let titel(groesse: 16pt, farbe: ink, schnitt: "semibold", bezug-farbe: muted) = {
  let t = text(fill: farbe, d.title)
  titel-h1(groesse: groesse, if schnitt == "semibold" { semibold(t) } else if schnitt == "medium" { medium(t) } else { t })
  if d.reference != none {
    v(-1mm)
    text(fill: bezug-farbe, d.reference)
  }
  v(5mm)
}

#let einleitung() = {
  let intro = d.at("intro", default: none)
  if intro != none {
    textbloecke(d.introBlocks, formatted)
    v(4mm)
  }
}

#let cols = d.at("labels", default: (columns: (pos: "Pos.", itemNumber: "Art.-Nr.", description: "Beschreibung", quantity: "Menge", unitPrice: "Einzelpreis", vat: "USt", net: "Netto"))).columns
#let noPrices = d.at("noPrices", default: false)
#let itemNumbers = d.at("itemNumbers", default: false)
#let hideVat = d.at("hideVatColumn", default: false)
#let withItem(cells, item) = if itemNumbers { (cells.at(0), item) + cells.slice(1) } else { cells }

// Tabellen bündig mit dem Text: Ohne Flächen hat die erste Spalte links und die letzte rechts keinen Innenabstand, so stehen
// „Pos.“ und die Beträge genau an den Kanten der Überschrift. Mit Flächen (Kopf als Fläche, Streifen, Gitter) bleibt der Text
// ebenso bündig, und die Fläche ragt um den Innenabstand in den Rand.
#let satz-tabelle(columns: (), inset: (x: 1.6mm, y: 2.2mm), haengend: false, ..args) = {
  let n = columns.len()
  if haengend {
    pad(left: -inset.x, right: -inset.x, table(columns: columns, inset: inset, ..args))
  } else {
    table(columns: columns, inset: (x, y) => (left: if x == 0 { 0pt } else { inset.x }, right: if x == n - 1 { 0pt } else { inset.x }, top: inset.y, bottom: inset.y), ..args)
  }
}

// Überschrift als eigene Zeile über die ganze Breite, Zwischensumme als eigene Zeile mit dem Betrag in der letzten Spalte
// (#2084); ohne die Felder bleibt eine Position eine Zeile. Über der Überschrift steht mehr Luft und unter ihr keine Linie,
// damit sie ihre Gruppe beginnt und nicht wie eine weitere Position wirkt (#2259)
#let ueberschrift-zelle(n, inhalt) = table.cell(colspan: n, stroke: (bottom: none), pad(top: 3mm, inhalt))
#let gegliedert(l, zeile, n, ueber: medium, summe: medium, vor: ()) = {
  let ueberschrift = l.at("heading", default: none)
  let zwischen = l.at("subtotal", default: none)
  (if ueberschrift != none { (ueberschrift-zelle(n, ueber(ueberschrift)),) } else { () }) + zeile + (
    // Tectovia: das Wort „Zwischensumme“ rechtsbündig direkt vor dem Betrag
    if zwischen != none { vor + (table.cell(colspan: n - 1 - vor.len(), align: right, summe(zwischen.label)), summe(zwischen.value)) } else { () }
  )
}

// Positionen. kopf formatiert eine Kopfzelle, stroke und fill kommen vom Layout; Spalte „Art.-Nr.“ nur mit Artikelnummern
// (BT-155), Spalte USt nur bei mehr als einem Satz, auf dem Lieferschein nur Position, Beschreibung und Menge
#let positionen(
  kopf: body => medium(text(size: 8pt, fill: accent, body)),
  stroke: (x, y) => if y == 0 { (bottom: 0.6pt + accent) } else { (bottom: 0.4pt + rule) },
  fill: none,
  inset: (x: 1.6mm, y: 2.2mm),
  haengend: auto,
) = {
  let spalten = withItem(if noPrices { (auto, 1fr, auto) } else if hideVat { (auto, 1fr, auto, auto, auto) } else { (auto, 1fr, auto, auto, auto, auto) }, auto)
  satz-tabelle(
    haengend: if haengend == auto { fill != none } else { haengend },
    columns: spalten,
    align: withItem(if noPrices { (left, left, right) } else if hideVat { (left, left, right, right, right) } else { (left, left, right, right, right, right) }, left),
    stroke: stroke,
    fill: fill,
    inset: inset,
    table.header(
      ..withItem(if noPrices {
        (kopf(cols.pos), kopf(cols.description), kopf(cols.quantity))
      } else if hideVat {
        (kopf(cols.pos), kopf(cols.description), kopf(cols.quantity), kopf(cols.unitPrice), kopf(cols.net))
      } else {
        (kopf(cols.pos), kopf(cols.description), kopf(cols.quantity), kopf(cols.unitPrice), kopf(cols.vat), kopf(cols.net))
      }, kopf(cols.at("itemNumber", default: "Art.-Nr."))),
    ),
    ..d.lines.enumerate().map(((i, l)) => {
      let detail = l.at("detail", default: none)
      let tag = l.at("kindLabel", default: none)
      let discount = l.at("discount", default: none)
      let desc = if detail == none and tag == none and discount == none { l.description } else {
        let parts = ()
        if tag != none { parts.push(medium(text(size: 8pt, fill: muted, tag))) }
        parts.push(if detail == none and tag == none { l.description } else { medium(l.description) })
        if detail != none { parts.push(text(size: 0.9em, fill: muted, textbloecke(l.detailBlocks, formatted))) }
        if discount != none { parts.push(text(size: 0.9em, fill: muted, discount)) }
        stack(spacing: 1.4mm, ..parts)
      }
      let zeile = angebots-zeile(l, withItem(if noPrices { (l.pos, desc, l.quantity) } else if hideVat { (l.pos, desc, l.quantity, l.unitPrice, l.net) } else { (l.pos, desc, l.quantity, l.unitPrice, l.rate, l.net) }, l.at("itemNumber", default: "")), muted, d.labels.at("notInTotal", default: none), beschreibung: if itemNumbers { 2 } else { 1 }, betrag: if noPrices { none } else { auto })
      // Die Zwischensumme beginnt unter der Beschreibung, die Spalte Pos. bleibt frei
      // Tectovia: „Summe <Gruppe>“ statt „Zwischensumme“, damit klar ist, dass die Summe nur für ihre Gruppe gilt
      let zwischen = l.at("subtotal", default: none)
      let kopf = d.lines.slice(0, i + 1).rev().find(x => x.at("heading", default: none) != none)
      let l = if zwischen != none and kopf != none { l + (subtotal: (label: "Summe " + kopf.heading, value: zwischen.value)) } else { l }
      gegliedert(l, zeile, spalten.len(), vor: ("",))
    }).flatten()
  )
  v(3mm)
}

#let zeilen-grid(zeilen, label-farbe: muted, wert-farbe: ink, row-gutter: 2.2mm) = grid(
  columns: (1fr, auto),
  align: (left, right),
  row-gutter: row-gutter,
  ..zeilen.map(r => (text(fill: label-farbe, r.label), text(fill: wert-farbe, r.value))).flatten()
)

// Summenblock rechts, mindestens 80 mm, sonst so breit wie die längste Zeile. stil: "linie" (Linie über dem Gesamtbetrag),
// "kasten" (Gesamtbetrag auf einer Fläche) oder "doppellinie"
#let summen(stil: "linie", farbe: accent, flaeche: accent-soft, kasten-text: ink, gesamt-groesse: 1em) = if d.totals != none { context {
  let zeilen = (..d.totals.rows, d.totals.gross)
  let breitest(werte) = calc.max(0pt, ..werte.map(wert => measure(text(wert)).width))
  let inhalt = breitest(zeilen.map(zeile => zeile.label)) + breitest(zeilen.map(zeile => zeile.value)) * (gesamt-groesse / 1em) + 8mm
  let breite = calc.min(satzbreite.to-absolute(), calc.max(80mm.to-absolute(), inhalt.to-absolute()))
  align(right, block(width: breite, breakable: false, {
    set block(spacing: 0pt)
    if d.totals.rows.len() > 0 {
      zeilen-grid(d.totals.rows)
      v(2.2mm)
    }
    let gesamt = grid(
      columns: (1fr, auto),
      align: (left + horizon, right + horizon),
      semibold(text(size: gesamt-groesse, fill: if stil == "kasten" { kasten-text } else { ink }, d.totals.gross.label)),
      semibold(text(size: gesamt-groesse, fill: if stil == "kasten" { kasten-text } else { ink }, d.totals.gross.value)),
    )
    if stil == "kasten" {
      // Die Fläche ragt in den Rand, der Text bleibt bündig mit den Zeilen darüber
      block(width: 100%, fill: flaeche, inset: (y: 2.6mm), outset: (x: 2mm), gesamt)
    } else if stil == "doppellinie" {
      // Wie in der Buchhaltung: Linie über der Summe, nur der Betrag doppelt unterstrichen
      line(length: 100%, stroke: 0.6pt + farbe)
      v(2.2mm)
      let betrag = semibold(text(size: gesamt-groesse, d.totals.gross.value))
      grid(
        columns: (1fr, auto),
        align: (left + top, right + top),
        semibold(text(size: gesamt-groesse, d.totals.gross.label)),
        context {
          let breite = measure(betrag).width
          stack(spacing: 0pt, betrag, v(1.4mm), line(length: breite, stroke: 0.5pt + farbe), v(0.9mm), line(length: breite, stroke: 0.5pt + farbe))
        },
      )
    } else {
      line(length: 100%, stroke: 0.6pt + farbe)
      v(2.2mm)
      gesamt
    }
    for extra in (d.totals.at("included", default: none), d.totals.at("euroTax", default: none)) {
      if extra != none and extra.rows.len() > 0 {
        v(2.6mm)
        set text(size: 0.9em)
        grid(
          columns: (1fr, auto),
          align: (left, right),
          row-gutter: 1.8mm,
          grid.cell(colspan: 2, text(fill: muted, extra.label + ":")),
          ..extra.rows.map(r => (text(fill: muted, r.label), text(fill: muted, r.value))).flatten()
        )
      }
    }
  }))
  v(8mm)
} }

// Zahlungsplan (Angebot, Auftragsbestätigung), Pflichthinweis ohne Steuerausweis, Zahlung mit GiroCode, Unterschrift
// (Lieferschein) und Hinweis
#let abschluss(kopf: body => medium(text(size: 8pt, fill: accent, body)), stroke: (x, y) => if y == 0 { (bottom: 0.6pt + accent) } else { (bottom: 0.4pt + rule) }) = {
  let plan = d.at("plan", default: none)
  if plan != none {
    block(breakable: false, {
      semibold(plan.title)
      v(1mm)
      satz-tabelle(
        columns: (auto, 1fr, auto, auto),
        align: (left, left, right, right),
        stroke: stroke,
        inset: (x: 1.6mm, y: 1.8mm),
        table.header(kopf(plan.columns.label), kopf(plan.columns.due), kopf(plan.columns.share), kopf(plan.columns.amount)),
        ..plan.rows.map(r => (r.label, r.due, r.share, r.amount)).flatten()
      )
    })
    v(4mm)
  }
  if d.taxNote != none {
    block(breakable: false, semibold(d.taxNote))
    v(2mm)
  }
  let girocode = girocode-feld(d, muted)
  if girocode != none {
    block(breakable: false, grid(columns: (1fr, 24mm), column-gutter: 8mm, align: (left + top, right + top), d.payment, girocode))
  } else if d.payment != none {
    block(breakable: false, d.payment)
  }
  let signature = d.at("signature", default: none)
  if signature != none {
    block(breakable: false, {
      signature.text
      v(14mm)
      block(width: 80mm, {
        line(length: 100%, stroke: 0.5pt + muted)
        v(1.5mm)
        text(size: 8pt, fill: muted, signature.label)
      })
    })
  }
  if d.note != none {
    v(2mm)
    textbloecke(d.noteBlocks, formatted)
  }
}

// Mahnung: Anrede, Einleitung, gemahnte Rechnungen, Forderung, Zahlung mit GiroCode, Schluss und Gruß
#let mahnung-inhalt(
  kopf: body => medium(text(size: 8pt, fill: accent, body)),
  stroke: (x, y) => if y == 0 { (bottom: 0.6pt + accent) } else { (bottom: 0.4pt + rule) },
  fill: none,
  summen-stil: "linie",
  haengend: auto,
) = {
  d.salutation
  parbreak()
  textbloecke(d.introBlocks, formatted)
  v(3mm)
  satz-tabelle(
    haengend: if haengend == auto { fill != none } else { haengend },
    columns: (1fr, auto, auto, auto),
    align: (left, right, right, right),
    stroke: stroke,
    fill: fill,
    inset: (x: 1.6mm, y: 2.2mm),
    table.header(kopf[Rechnung], kopf[Rechnungsdatum], kopf[Fällig seit], kopf[Offen]),
    ..d.invoices.map(i => (i.number, i.date, i.due, i.open)).flatten()
  )
  v(3mm)
  align(right, block(width: 95mm, breakable: false, {
    set block(spacing: 0pt)
    zeilen-grid(d.rows)
    v(2.2mm)
    let gesamt = grid(columns: (1fr, auto), align: (left, right), semibold(d.total.label), semibold(d.total.value))
    if summen-stil == "kasten" {
      block(width: 100%, fill: accent-soft, inset: (y: 2.6mm), outset: (x: 2mm), gesamt)
    } else {
      line(length: 100%, stroke: 0.6pt + accent)
      v(2.2mm)
      gesamt
    }
  }))
  v(8mm)
  let girocode = girocode-feld(d, muted)
  if girocode != none {
    block(breakable: false, grid(columns: (1fr, 24mm), column-gutter: 8mm, align: (left + top, right + top), semibold(d.payment), girocode))
  } else {
    block(breakable: false, semibold(d.payment))
  }
  v(2mm)
  textbloecke(d.closingBlocks, formatted)
  v(4mm)
  d.greeting.split("\n").join(linebreak())
}

#show: seite.with(groesse: 9.5pt)

#logo()
#anschrift()
#infoblock(rahmen: inhalt => block(inset: (left: 3mm), stroke: (left: 0.6pt + accent), inhalt))
#bis-betreff()
#info-ueberlauf(spalte: inhalt => block(width: 100%, inset: (left: 3mm), stroke: (left: 0.6pt + accent), inhalt))
#titel(groesse: 17pt)
#einleitung()
// Tectovia: keine Linien in der Positionstabelle, Tabellenkopf grau hinterlegt, Gesamtbetrag auf grauer Fläche
#let tectovia-grau = rgb("#eef1f4")
#positionen(stroke: (x, y) => none, fill: (x, y) => if y == 0 { tectovia-grau } else { none })
#summen(stil: "kasten", flaeche: tectovia-grau)
#abschluss()
