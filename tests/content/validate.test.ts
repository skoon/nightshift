import { describe, expect, it } from 'vitest';
import { validateContent, type RawContent } from '../../src/content/validate';

const good = (): RawContent => ({
  flags: { 'met-kudo': 'met Kudo' },
  speakers: { kudo: { name: 'Kudo' }, narrator: { name: '' } },
  clocks: [{ id: 'kudo-trust', label: "Kudo's trust", segments: 6 }],
  drives: [{ id: 'counter', label: 'Counter', summary: 's', clocks: ['kudo-trust'], unlockIf: null, completeWhen: { clock: 'kudo-trust', min: 6 } }],
  slots: [
    {
      id: 'dishes',
      location: 'kudo-stand',
      label: 'Wash dishes',
      risk: 'safe',
      unlockIf: { flag: 'met-kudo' },
      outcomes: { positive: { cred: 3, clock: 'kudo-trust:+1', text: 'p' }, neutral: { text: 'n' }, negative: { energy: -1, text: 'x' } },
    },
  ],
  locations: [
    { id: 'kudo-stand', name: 'Kudo', blurb: 'b', plot: 'stall', interior: null, speaker: 'kudo', dialogue: 'kudo', slots: ['dishes'], shop: [{ id: 'bowl', label: 'Bowl', cost: 4, effects: { energy: 2 } }] },
  ],
  dialogue: [{ id: 'kudo', nodes: { start: { speaker: 'kudo', text: 'Hi.', onEnter: { flags: ['met-kudo'] }, end: true } } }],
  interiors: [],
});

describe('validateContent', () => {
  it('accepts consistent content', () => {
    expect(validateContent(good())).toEqual([]);
  });

  it('reports broken slot, location, drive and dialogue references', () => {
    const c = good();
    (c.slots[0] as { location: string }).location = 'nowhere';
    (c.drives[0] as { clocks: string[] }).clocks = ['ghost-clock'];
    (c.locations[0] as { dialogue: string }).dialogue = 'missing-graph';
    (c.locations[0] as { speaker: string }).speaker = 'ghost';
    const errs = validateContent(c).join('\n');
    expect(errs).toMatch(/slot "dishes".*unknown location "nowhere"/);
    expect(errs).toMatch(/location "kudo-stand" lists slot "dishes" but the slot belongs to "nowhere"/);
    expect(errs).toMatch(/drive "counter".*unknown clock "ghost-clock"/);
    expect(errs).toMatch(/location "kudo-stand".*unknown dialogue "missing-graph"/);
    expect(errs).toMatch(/location "kudo-stand".*unknown speaker "ghost"/);
  });

  it('requires every band with text, a valid risk and positive clock segments', () => {
    const c = good();
    const slot = c.slots[0] as { risk: string; outcomes: Record<string, unknown> };
    slot.risk = 'reckless';
    delete slot.outcomes.neutral;
    (c.clocks[0] as { segments: number }).segments = 0;
    const errs = validateContent(c).join('\n');
    expect(errs).toMatch(/slot "dishes".*risk/);
    expect(errs).toMatch(/slot "dishes".*neutral/);
    expect(errs).toMatch(/clock "kudo-trust".*segments/);
  });

  it('includes dialogue graph errors and duplicate ids', () => {
    const c = good();
    c.dialogue.push({ id: 'kudo', nodes: { start: { speaker: 'kudo', text: 'dup', end: true } } });
    c.dialogue.push({ id: 'bad', nodes: { start: { speaker: 'kudo', text: 'x', onEnter: { flags: ['nope'] }, end: true } } });
    const errs = validateContent(c).join('\n');
    expect(errs).toMatch(/duplicate dialogue id "kudo"/);
    expect(errs).toMatch(/undeclared flag "nope"/);
  });

  it('checks unlock and shop conditions against declared flags', () => {
    const c = good();
    (c.slots[0] as { unlockIf: unknown }).unlockIf = { flag: 'unknown-flag' };
    (c.locations[0] as { shop: { effects: unknown }[] }).shop[0]!.effects = { clock: 'nope:+1' };
    const errs = validateContent(c).join('\n');
    expect(errs).toMatch(/undeclared flag "unknown-flag"/);
    expect(errs).toMatch(/unknown clock "nope"/);
  });
});

describe('district meta', () => {
  const meta = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
    id: 'district-01',
    name: 'District 01',
    setting: 'wet',
    moodClock: 'kudo-trust',
    sky: { top: '#000000', horizon: '#111111', glow: '#222222' },
    ...over,
  });
  const withDistrict = (m: Record<string, unknown>, spawnPlot: unknown = 'kudo-stand', folder = 'district-01'): RawContent => ({
    ...good(),
    districts: [{ folder, meta: m, spawnPlot, locations: ['kudo-stand'] }],
  });

  it('accepts a consistent district', () => {
    expect(validateContent(withDistrict(meta()))).toEqual([]);
  });

  it('reports a spawnPlot outside the district', () => {
    expect(validateContent(withDistrict(meta(), 'elsewhere')).join('\n')).toMatch(/district "district-01".*spawnPlot "elsewhere" is not one of its locations/);
  });

  it('reports a spawnPlot with an interior', () => {
    const c = withDistrict(meta());
    (c.locations[0] as { interior: string | null; plot: string }).interior = 'room';
    (c.locations[0] as { plot: string }).plot = 'door';
    c.interiors = [{ id: 'room' }];
    expect(validateContent(c).join('\n')).toMatch(/district "district-01".*spawnPlot "kudo-stand" has an interior/);
  });

  it('reports an undeclared moodClock', () => {
    expect(validateContent(withDistrict(meta({ moodClock: 'ghost' }))).join('\n')).toMatch(/district "district-01".*unknown moodClock "ghost"/);
  });

  it("reports a meta id that doesn't match its folder", () => {
    expect(validateContent(withDistrict(meta({ id: 'district-09' }))).join('\n')).toMatch(/district "district-01".*meta id "district-09" doesn't match its folder/);
  });

  it('reports a bad sky colour and an unknown meta field', () => {
    const errs = validateContent(withDistrict(meta({ sky: { top: 'blue', horizon: '#111111', glow: '#222222' }, extra: 1 }))).join('\n');
    expect(errs).toMatch(/district "district-01".*sky\.top must be a #rrggbb colour/);
    expect(errs).toMatch(/district "district-01".*unknown field "extra"/);
  });

  it('reports flags and speakers declared twice across folders', () => {
    const c = withDistrict(meta());
    c.duplicates = ['flag "met-kudo"', 'speaker "kudo"'];
    const errs = validateContent(c).join('\n');
    expect(errs).toMatch(/duplicate flag "met-kudo" across districts/);
    expect(errs).toMatch(/duplicate speaker "kudo" across districts/);
  });
});

describe('shipped content', () => {
  it('validates clean through the build plugin loader', async () => {
    const { contentErrors } = await import('../../tools/vite-plugin-content');
    const { resolve } = await import('node:path');
    expect(contentErrors(resolve(__dirname, '../../src/content'))).toEqual([]);
  });
});
