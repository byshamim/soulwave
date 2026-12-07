import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

/** px value of `prop` in the first rule whose selector is exactly `selector`. */
function px(selector: string, prop: string): number {
  const rule = css.match(new RegExp(`(^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`));
  const v = rule?.[2].match(new RegExp(`(^|[\\s;])${prop}:\\s*(\\d+)px`));
  return v ? Number(v[2]) : 0;
}

describe('touch targets (Apple HIG minimum 44 px)', () => {
  it.each(['.icon-btn', '.stepper button'])('%s is at least 44 x 44 px', (sel) => {
    expect(px(sel, 'width')).toBeGreaterThanOrEqual(44);
    expect(px(sel, 'height')).toBeGreaterThanOrEqual(44);
  });
});
