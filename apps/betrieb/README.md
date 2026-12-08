# Betrieb

Eigene App für Anfragen, Angebote und Termine eines kleinen Reinigungsbetriebs. Sie spricht über die REST-API mit Haben.
Ein Build läuft in zwei Teilen, gewählt mit `BETRIEB_TEIL`:

- `innen`: Oberfläche für den Betrieb, mit Zugriff auf Haben (`HABEN_API_TOKEN`).
- `kunde`: Seiten für Kunden aus dem Internet. Er kennt weder `HABEN_API_TOKEN` noch `BETRIEB_AUTH_SECRET` und startet nicht,
  wenn eine der beiden gesetzt ist.

## Start in der Entwicklung

Die Dienste stehen in `compose.override.yml` im Hauptordner und nutzen das Dev-Image von Haben:

```sh
docker compose up -d betrieb-innen betrieb-kunde
curl -s localhost:3100/gesund   # {"ok":true,"teil":"innen"}
curl -s localhost:3101/gesund   # {"ok":true,"teil":"kunde"}
```

Der Innenteil läuft auf `127.0.0.1:3100`, der Kundenteil auf `127.0.0.1:3101`, Haben auf `3000`. Den Dev-Start übernimmt
`dev-start.sh` (ohne Haben-Migrationen). Der Kundenteil wartet, bis der Innenteil `bun install` beendet hat.

Das echte Haben-Token gehört in `apps/betrieb/.env` (steht nicht im Repository, `.env` ist in `.gitignore`):

```
HABEN_API_TOKEN=haben_...
```

Ohne diese Datei setzt der Innenteil einen Platzhalter, mit dem er startet, aber Haben nicht erreicht.

## Verbindung zu Haben und Typen

Betrieb erreicht Haben im Compose-Netz unter `HABEN_API_URL=http://app:3000` (ohne `/api/v1`). Haben (Vite) lehnt fremde Hostnamen
ab; darum setzt `compose.override.yml` am Dienst `app` `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=app` (siehe `docs/entwicklung.md`).
Nach einer Änderung dort `docker compose up -d app`.

Die Typen der Haben-API entstehen aus der laufenden Instanz und liegen eingecheckt in `haben-api/` (`openapi.json`, `api.d.ts`;
außerhalb von `src`, weil die erzeugte Datei die Grenze von 400 Zeilen überschreitet):

```sh
docker compose run --rm -u bun -e HABEN_API_URL=http://app:3000 app bun run --cwd apps/betrieb haben:typen
```

## Datenbank

Die Datenbank `betrieb` liegt auf dem Dienst `db`, mit den Schemata `innen` (nur Innenteil) und `kunde` (beide Teile). Rollen
legt der Betreiber an, nicht die App. In der Entwicklung einmal:

```sh
docker compose run --rm -u bun app bun apps/betrieb/scripts/rollen-dev.ts   # Rollen betrieb_innen, betrieb_kunde (Passwort betrieb) und Datenbank
docker compose run --rm -u bun -e BETRIEB_MIGRATION_DATABASE_URL=postgres://haben:haben@db:5432/betrieb app bun run --cwd apps/betrieb db:migrate
```

Die Rechte stehen in `drizzle/0001_rechte.sql`; die Rollen müssen vorher existieren. Neue Migrationen: `bun run db:generate`.

## Einbindung in Haben als „Eigene Seite“

Haben kann externe Seiten im Menü zeigen. Betrieb trägt man dort als „Eigene Seite“ mit der Adresse des Innenteils ein
(Entwicklung `http://localhost:3100`). Die Seite erscheint in Haben in einem eingebetteten Rahmen; die Anmeldung bleibt die
von Betrieb.

## Umgebungsvariablen

| Variable | Teil | Bedeutung |
| --- | --- | --- |
| `BETRIEB_TEIL` | beide | `innen` oder `kunde` |
| `BETRIEB_DATABASE_URL` | beide | Datenbank `betrieb`, mit der Rolle des Teils |
| `BETRIEB_MIGRATION_DATABASE_URL` | nur Migrationen | Eigentümer der Datenbank |
| `BETRIEB_AUTH_URL` | beide | Öffentliche Adresse des Teils |
| `BETRIEB_AUTH_SECRET` | nur innen | mindestens 32 Zeichen |
| `HABEN_API_URL` | nur innen | Adresse der Haben-API |
| `HABEN_OEFFENTLICHE_URL` | nur innen, optional | Adresse von Haben im Browser (http oder https); ohne sie zeigt Betrieb keinen Link „Zu Haben“ |
| `HABEN_API_TOKEN` | nur innen | API-Token aus Haben |
| `BETRIEB_SETUP_CODE` | nur innen, optional | Code für die Ersteinrichtung |
