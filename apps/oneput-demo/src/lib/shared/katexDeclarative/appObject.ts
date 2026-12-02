import { declarativeAppWith } from '../../common/declarative.js';
import type { DemoDocument } from '../katex/katex.js';
import { createContent } from './content.js';
import { KatexFormula } from './KatexFormula.js';
import { createMachine } from './machine.js';

/**
 * The KaTeX machine as a child of a routed app (`ROUTED_DECL`), see
 * {@link declarativeAppWith}. Accepted formulas go in `doc`.
 */
export function createApp({ doc }: { doc: DemoDocument }) {
  const formula = new KatexFormula(doc);
  return declarativeAppWith(createMachine(doc, formula), createContent(formula));
}
