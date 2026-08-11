import { describe, expect, it } from 'vitest';
import { validateGraph } from '../../src/narrative/DialogueSchema';
import kudo from '../../src/content/district-01/dialogue/kudo.json';
import voss from '../../src/content/district-01/dialogue/voss.json';
import signal from '../../src/content/district-01/dialogue/signal.json';
describe('authored content validates', () => {
  for (const [name, g] of Object.entries({ kudo, voss, signal })) {
    it(name, () => {
      const r = validateGraph(g);
      if (!r.ok) throw new Error(name + ' errors:\n' + r.errors.join('\n'));
      expect(r.graph.nodes.length).toBeGreaterThan(0);
    });
  }
});
