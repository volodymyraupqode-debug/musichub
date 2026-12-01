// Shared state of one `toAlphaTab` run: the id map under construction and the diagnostics.
// Locations are zero-based MHD indices, which are also the indices of the generated alphaTab
// objects (track, staff, bar = master-bar index, voice, beat, note), so K7's `location` keeps its
// meaning for the export direction.
import type {
  Diagnostic,
  DiagnosticAspect,
  DiagnosticCode,
  DiagnosticLocation,
  DiagnosticSeverity,
} from '../diagnostics/diagnostic.js';
import type { RenderIdMap } from './types.js';

type Entry = {
  severity: DiagnosticSeverity;
  aspect: DiagnosticAspect;
  feature: string;
  detail: string;
  mhdIds: readonly string[];
  location?: DiagnosticLocation | undefined;
};

/**
 * Losses without notation meaning (velocity, hands, colours, …) are collected per feature and
 * reported once per document with every affected MHD id, so that they stay visible without one
 * diagnostic per note.
 */
type Grouped = { code: DiagnosticCode; aspect: DiagnosticAspect; detail: string; ids: string[] };

export class RenderContext {
  private readonly list: Diagnostic[] = [];
  private readonly grouped = new Map<string, Grouped>();
  private readonly toMhd = new WeakMap<object, string>();
  private readonly byId = new Map<string, object>();

  map(object: object, mhdId: string): void {
    this.toMhd.set(object, mhdId);
    this.byId.set(mhdId, object);
  }

  idMap(): RenderIdMap {
    const { toMhd, byId } = this;
    return {
      toMhd,
      byId,
      mhdIdOf: (object) => toMhd.get(object),
      get: <T extends object>(mhdId: string) => byId.get(mhdId) as T | undefined,
    };
  }

  report(code: DiagnosticCode, entry: Entry): void {
    const diagnostic: Diagnostic = {
      code,
      severity: entry.severity,
      aspect: entry.aspect,
      feature: entry.feature,
      mhdIds: [...entry.mhdIds],
      detail: entry.detail,
    };
    if (entry.location) diagnostic.location = { ...entry.location };
    this.list.push(diagnostic);
  }

  /** A feature alphaTab cannot hold: it is missing from the Render Score. */
  unsupported(entry: Omit<Entry, 'severity'> & { severity?: DiagnosticSeverity }): void {
    this.report('unsupported', { severity: 'warning', ...entry });
  }

  /** Held by the Render Score, but drawn incompletely by alphaTab. */
  renderLimited(
    entry: Omit<Entry, 'severity' | 'aspect'> & { severity?: DiagnosticSeverity },
  ): void {
    this.report('render-limited', { severity: 'warning', aspect: 'notation', ...entry });
  }

  /** Held by the Render Score with a nearby value. */
  approximated(entry: Omit<Entry, 'severity'> & { severity?: DiagnosticSeverity }): void {
    this.report('approximated', { severity: 'warning', ...entry });
  }

  /** One `info` diagnostic per feature for the whole document, listing every affected id. */
  group(
    feature: string,
    id: string,
    detail: string,
    code: DiagnosticCode = 'unsupported',
    aspect: DiagnosticAspect = 'all',
  ): void {
    const entry = this.grouped.get(feature);
    if (entry) entry.ids.push(id);
    else this.grouped.set(feature, { code, aspect, detail, ids: [id] });
  }

  diagnostics(): Diagnostic[] {
    const grouped = [...this.grouped].map(([feature, entry]): Diagnostic => ({
      code: entry.code,
      severity: 'info',
      aspect: entry.aspect,
      feature,
      mhdIds: [...entry.ids],
      detail: entry.detail,
    }));
    return [...this.list, ...grouped];
  }
}
