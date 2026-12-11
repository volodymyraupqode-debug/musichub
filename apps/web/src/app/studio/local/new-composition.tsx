import {
  COMPOSITION_TEMPLATES,
  DEFAULT_COMPOSITION_TITLE,
  TEMPLATE_CATEGORIES,
  TEMPLATE_MAX_BARS,
  TEMPLATE_MAX_TEMPO,
  TEMPLATE_MIN_BARS,
  TEMPLATE_MIN_TEMPO,
  getTemplate,
  type CompositionTemplate,
  type TemplateOptions,
} from '@musichub/music-model';
import { Alert, Button } from '@musichub/ui';
import { useId, useRef, useState, type FormEvent } from 'react';
import {
  KEY_SIGNATURE_CHOICES,
  TIME_SIGNATURE_CHOICES,
  defaultsSummary,
  keyLabel,
  keyValue,
  parseKey,
  parseTime,
  timeValue,
  trackSummary,
} from '@/lib/templates';

/** The error of a creation attempt: a user-safe sentence and the option at fault, if any. */
export type CreateError = { message: string; option?: keyof TemplateOptions };

type Props = {
  /** Creates the document and opens it in the Studio; returns the error, or null on success. */
  onCreate(templateId: string, options: TemplateOptions): CreateError | null;
};

type Fields = { tempo: string; time: string; key: string; bars: string };

const fieldsOf = (template: CompositionTemplate): Fields => ({
  tempo: String(template.tempo),
  time: timeValue(template.timeSignature),
  key: keyValue(template.keySignature),
  bars: String(template.barCount),
});

const BLANK = COMPOSITION_TEMPLATES[0] as CompositionTemplate;
const ARRANGEMENTS = TEMPLATE_CATEGORIES.filter((category) => category.id !== 'blank');

/**
 * "New composition" (MUSIC_ENGINE.md §3.4a; DESIGN_SYSTEM.md §6 *New composition*): a compact button
 * on the "Score file" label line, which has room at every width, so the header is no taller than
 * without it and the score keeps its place on the screen. It opens a modal dialog with the blank composition, the arrangement templates grouped by category
 * (one radio group: arrow keys move between them) and the document defaults the person may
 * change. Create builds the document with music-model's `createDocumentFromTemplate` (through
 * `onCreate`) and the Studio opens it as it opens a file. Nothing is saved or uploaded.
 */
export function NewComposition({ onCreate }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const base = useId();
  const [templateId, setTemplateId] = useState(BLANK.id);
  const [title, setTitle] = useState('');
  const [fields, setFields] = useState<Fields>(fieldsOf(BLANK));
  const [error, setError] = useState<CreateError | null>(null);

  const choose = (id: string) => {
    const template = getTemplate(id);
    if (!template) return;
    setTemplateId(id);
    setFields(fieldsOf(template)); // each template brings its own defaults
    setError(null);
  };
  const open = () => {
    setError(null);
    dialog.current?.showModal();
  };
  const close = () => {
    dialog.current?.close();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const tempo = Number(fields.tempo);
    const barCount = Number(fields.bars);
    const options: TemplateOptions = {
      title: title.trim() === '' ? DEFAULT_COMPOSITION_TITLE : title,
      tempo: fields.tempo.trim() === '' ? Number.NaN : tempo,
      barCount: fields.bars.trim() === '' ? Number.NaN : barCount,
    };
    const time = parseTime(fields.time);
    const key = parseKey(fields.key);
    if (time) options.timeSignature = time;
    if (key) options.keySignature = key;
    const failure = onCreate(templateId, options);
    setError(failure);
    if (!failure) close();
  };

  const id = (name: string) => `${base}-${name}`;
  const invalid = (option: keyof TemplateOptions) => (error?.option === option ? true : undefined);
  const describedBy = (option: keyof TemplateOptions, hint: string) =>
    error?.option === option ? `${hint} ${id('error')}` : hint;

  const card = (template: CompositionTemplate) => (
    <label key={template.id} className="template-card" data-template-id={template.id}>
      <input
        type="radio"
        name={id('template')}
        value={template.id}
        checked={templateId === template.id}
        onChange={() => choose(template.id)}
        aria-labelledby={id(`${template.id}-name`)}
        aria-describedby={id(`${template.id}-details`)}
      />
      <span id={id(`${template.id}-name`)} className="template-card-name">
        {template.name}
      </span>
      <span id={id(`${template.id}-details`)} className="template-card-details">
        <span className="template-card-description">{template.description}</span>
        <span className="template-card-tracks">
          {template.tracks.map((track) => (
            <span key={track.name} className="template-card-track">
              {trackSummary(track)}
            </span>
          ))}
        </span>
        <span className="studio-hint">{defaultsSummary(template)}</span>
      </span>
    </label>
  );

  return (
    <>
      <button
        ref={opener}
        type="button"
        className="studio-text-button studio-new-composition"
        aria-describedby={id('hint')}
        aria-haspopup="dialog"
        onClick={open}
        data-testid="new-composition"
      >
        New composition…
      </button>
      <span id={id('hint')} className="studio-visually-hidden">
        Start from a blank score or an arrangement template. It opens here and is not saved.
      </span>
      <dialog
        ref={dialog}
        className="template-dialog"
        aria-labelledby={id('heading')}
        aria-describedby={id('intro')}
        data-testid="template-dialog"
        onClose={() => opener.current?.focus()}
      >
        <form onSubmit={submit} noValidate className="template-form">
          <div className="template-dialog-head">
            <h2 id={id('heading')} className="template-dialog-title">
              New composition
            </h2>
            <p id={id('intro')} className="studio-hint">
              Choose a starting point. The composition has the instruments, tunings and settings
              shown and no notes yet. It opens in this Studio; saving is not available yet, so
              download it to keep it.
            </p>
          </div>
          <fieldset className="template-choices">
            <legend className="studio-label">Starting point</legend>
            <section aria-labelledby={id('blank')} className="template-group">
              <h3 id={id('blank')} className="template-group-title">
                Blank
              </h3>
              <div className="template-grid">{card(BLANK)}</div>
            </section>
            {ARRANGEMENTS.map((category) => (
              <section
                key={category.id}
                aria-labelledby={id(category.id)}
                className="template-group"
              >
                <h3 id={id(category.id)} className="template-group-title">
                  {category.name} templates
                </h3>
                <div className="template-grid">
                  {COMPOSITION_TEMPLATES.filter((t) => t.category === category.id).map(card)}
                </div>
              </section>
            ))}
          </fieldset>
          <fieldset className="template-options">
            <legend className="studio-label">Details</legend>
            <div className="template-option">
              <label htmlFor={id('title')}>Title</label>
              <input
                type="text"
                value={title}
                maxLength={200}
                placeholder={DEFAULT_COMPOSITION_TITLE}
                aria-invalid={invalid('title')}
                aria-describedby={describedBy('title', id('title-hint'))}
                onChange={(event) => setTitle(event.target.value)}
                id={id('title')}
                data-testid="template-title"
              />
              <span id={id('title-hint')} className="studio-hint">
                Empty: “{DEFAULT_COMPOSITION_TITLE}”.
              </span>
            </div>
            <div className="template-option">
              <label htmlFor={id('tempo')}>Tempo (bpm)</label>
              <input
                type="number"
                inputMode="decimal"
                min={TEMPLATE_MIN_TEMPO}
                max={TEMPLATE_MAX_TEMPO}
                value={fields.tempo}
                aria-invalid={invalid('tempo')}
                aria-describedby={describedBy('tempo', id('tempo-hint'))}
                onChange={(event) => setFields({ ...fields, tempo: event.target.value })}
                id={id('tempo')}
                data-testid="template-tempo"
              />
              <span id={id('tempo-hint')} className="studio-hint">
                {TEMPLATE_MIN_TEMPO}–{TEMPLATE_MAX_TEMPO}
              </span>
            </div>
            <div className="template-option">
              <label htmlFor={id('time')}>Time signature</label>
              <select
                value={fields.time}
                onChange={(event) => setFields({ ...fields, time: event.target.value })}
                id={id('time')}
                data-testid="template-time"
              >
                {TIME_SIGNATURE_CHOICES.map((choice) => (
                  <option key={timeValue(choice)} value={timeValue(choice)}>
                    {timeValue(choice)}
                  </option>
                ))}
              </select>
            </div>
            <div className="template-option">
              <label htmlFor={id('key')}>Key</label>
              <select
                value={fields.key}
                onChange={(event) => setFields({ ...fields, key: event.target.value })}
                id={id('key')}
                data-testid="template-key"
              >
                {KEY_SIGNATURE_CHOICES.map((choice) => (
                  <option key={keyValue(choice)} value={keyValue(choice)}>
                    {keyLabel(choice)}
                  </option>
                ))}
              </select>
            </div>
            <div className="template-option">
              <label htmlFor={id('bars')}>Bars</label>
              <input
                type="number"
                inputMode="numeric"
                min={TEMPLATE_MIN_BARS}
                max={TEMPLATE_MAX_BARS}
                step={1}
                value={fields.bars}
                aria-invalid={invalid('barCount')}
                aria-describedby={describedBy('barCount', id('bars-hint'))}
                onChange={(event) => setFields({ ...fields, bars: event.target.value })}
                id={id('bars')}
                data-testid="template-bars"
              />
              <span id={id('bars-hint')} className="studio-hint">
                {TEMPLATE_MIN_BARS}–{TEMPLATE_MAX_BARS}
              </span>
            </div>
          </fieldset>
          {error ? (
            <Alert
              id={id('error')}
              variant="danger"
              title="The composition could not be created."
              data-testid="template-error"
            >
              {error.message}
            </Alert>
          ) : null}
          <div className="template-actions">
            <Button type="submit" data-testid="template-create">
              Create composition
            </Button>
            <Button type="button" variant="secondary" onClick={close}>
              Cancel
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
