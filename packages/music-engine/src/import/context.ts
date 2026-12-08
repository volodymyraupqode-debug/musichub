// Shared state of one `fromAlphaTab` run: the id source, the diagnostics collector and what the
// source format means for staff transposition.
import type * as alphaTab from '@coderline/alphatab';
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

  /**
   * `trackTransposition`: the source stores one transposition per track (Guitar Pro 6–8, GPIF).
   * alphaTab 1.9.0's GPIF reader sets it only on the staves that exist when it reads the track's
   * `<Transpose>`; the staves it creates afterwards keep 0. For such a source every staff takes
   * the track's value (the first staff's), which is what the file means.
   */
  constructor(
    readonly id: () => string,
    readonly trackTransposition = false,
  ) {}

  /** The display transposition of a staff in semitones, as the source file means it. */
  transpositionOf(staff: alphaTab.model.Staff): number {
    if (!this.trackTransposition) return staff.displayTranspositionPitch;
    return staff.track.staves[0]?.displayTranspositionPitch ?? staff.displayTranspositionPitch;
  }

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
