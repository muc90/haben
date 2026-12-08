export type HabenIssue = { path: string; message: string };

/** Fehler aus der Haben-API; Meldung und Felder kommen aus der Antwort, nie das Token */
export class HabenApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly issues: HabenIssue[];

  constructor(status: number, code: string, message: string, issues: HabenIssue[] = []) {
    super(message);
    this.name = "HabenApiError";
    this.status = status;
    this.code = code;
    this.issues = issues;
  }
}
