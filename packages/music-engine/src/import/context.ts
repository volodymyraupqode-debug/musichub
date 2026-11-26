// Shared state of one `fromAlphaTab` run: the id source and the diagnostics collector.
import type {
  Diagnostic,
  DiagnosticAspect,
  DiagnosticCode,
  DiagnosticLocation,
  DiagnosticSeverity,
} from '../diagnostics/diagnostic.js';

export type Report = {
  code: DiagnosticCode;
  severity: DiagnosticSeverity;
  aspect: DiagnosticAspect;
  feature: string;
  detail: string;
  mhdIds?: readonly string[];
  location?: DiagnosticLocation;
};

export class ImportContext {
  readonly diagnostics: Diagnostic[] = [];

  constructor(readonly id: () => string) {}

  report(entry: Report): void {
    const diagnostic: Diagnostic = {
      code: entry.code,
      severity: entry.severity,
      aspect: entry.aspect,
      feature: entry.feature,
      mhdIds: [...(entry.mhdIds ?? [])],
      detail: entry.detail,
    };
    if (entry.location) diagnostic.location = { ...entry.location };
    this.diagnostics.push(diagnostic);
  }

  /** A feature MHD cannot hold; the rest of the element is imported. */
  unsupported(
    feature: string,
    detail: string,
    location: DiagnosticLocation | undefined,
    options: {
      mhdIds?: readonly string[];
      aspect?: DiagnosticAspect;
      severity?: DiagnosticSeverity;
    } = {},
  ): void {
    this.report({
      code: 'unsupported',
      severity: options.severity ?? 'warning',
      aspect: options.aspect ?? 'all',
      feature,
      detail,
      ...(options.mhdIds ? { mhdIds: options.mhdIds } : {}),
      ...(location ? { location } : {}),
    });
  }

  /** Content that cannot be represented without changing pitch, rhythm or notes: the import fails. */
  fatal(feature: string, detail: string, location: DiagnosticLocation | undefined): void {
    this.unsupported(feature, detail, location, { severity: 'error' });
  }

  approximated(
    feature: string,
    detail: string,
    location: DiagnosticLocation | undefined,
    options: {
      mhdIds?: readonly string[];
      aspect?: DiagnosticAspect;
      severity?: DiagnosticSeverity;
    } = {},
  ): void {
    this.report({
      code: 'approximated',
      severity: options.severity ?? 'warning',
      aspect: options.aspect ?? 'all',
      feature,
      detail,
      ...(options.mhdIds ? { mhdIds: options.mhdIds } : {}),
      ...(location ? { location } : {}),
    });
  }

  get failed(): boolean {
    return this.diagnostics.some((d) => d.severity === 'error');
  }
}
