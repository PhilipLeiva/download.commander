import { describe, expect, it } from 'vitest';
import { createPacer } from '../server/pace';

describe('broadcast pace', () => {
  const setUp = () => {
    const clock = { now: 1_000_000 };
    return { clock, pacer: createPacer(1000, 4, () => clock.now) };
  };

  it('sends the head start at once, then keeps to the clock', () => {
    const { clock, pacer } = setUp();
    expect(pacer.wait()).toBe(0);
    pacer.add(4000);
    expect(pacer.wait()).toBe(0);
    pacer.add(500);
    expect(pacer.wait()).toBe(500);
    clock.now += 500;
    expect(pacer.wait()).toBe(0);
  });

  it('makes up for a pause between tracks and for a clock that is put right in jumps', () => {
    const { clock, pacer } = setUp();
    pacer.add(4000);
    clock.now += 2400;
    expect(pacer.ahead()).toBeCloseTo(1.6);
    pacer.add(2400);
    expect([pacer.ahead(), pacer.wait()]).toEqual([4, 0]);
  });

  it('starts over after a sleep or a changed clock instead of rushing or falling silent', () => {
    const { clock, pacer } = setUp();
    pacer.add(4000);
    clock.now += 3_600_000;
    expect(pacer.ahead()).toBe(0);
    pacer.add(4000);
    clock.now -= 3_600_000;
    expect(pacer.wait()).toBe(0);
  });
});
