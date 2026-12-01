import { describe, expect, it } from 'vitest';
import type { RawSticks } from '../src/input/duml';
import { InputManager, shapeAxis } from '../src/input/inputManager';

const centered: RawSticks = { leftH: 1024, leftV: 1024, rightH: 1024, rightV: 1024, wheel: 1024 };

const setup = () => {
  const rc = { status: 'idle', sticks: null as RawSticks | null };
  const pressed = new Set<string>();
  const keyboard = {
    axis: (negative: string, positive: string) =>
      Number(pressed.has(positive)) - Number(pressed.has(negative)),
  };
  return { rc, pressed, input: new InputManager(rc, keyboard) };
};

describe('curva de los ejes', () => {
  it('tiene zona muerta, es suave al centro y llega al máximo', () => {
    expect(shapeAxis(0.04)).toBe(0);
    expect(shapeAxis(0.05)).toBeLessThan(0.01);
    expect(shapeAxis(0.5)).toBeLessThan(0.5);
    expect(shapeAxis(1)).toBeCloseTo(1);
    expect(shapeAxis(-1)).toBeCloseTo(-1);
  });
});

describe('control y teclado', () => {
  it('usa Mode 2 con el control', () => {
    const { rc, input } = setup();
    rc.status = 'connected';
    rc.sticks = { leftV: 1684, leftH: 364, rightV: 1684, rightH: 364, wheel: 1684 };
    input.update();
    expect(input.source).toBe('rc');
    expect(input.centered).toBe(false);
    const { throttle, yaw, forward, right, wheel } = input.read();
    [throttle, forward, wheel].forEach((value) => expect(value).toBeCloseTo(1));
    [yaw, right].forEach((value) => expect(value).toBeCloseTo(-1));
  });

  it('usa el teclado si no hay control', () => {
    const { pressed, input } = setup();
    pressed.add('KeyW').add('ArrowLeft');
    input.update();
    expect(input.read()).toEqual({ throttle: 1, yaw: 0, forward: 0, right: -1, wheel: 0 });
  });

  it('un corte pone los ejes en cero y no pasa solo al teclado', () => {
    const { rc, pressed, input } = setup();
    rc.status = 'connected';
    rc.sticks = { ...centered };
    input.update();
    pressed.add('KeyW');

    for (const status of ['stale', 'closing', 'error', 'connecting']) {
      rc.status = status;
      rc.sticks = null;
      input.update();
      expect(input.lost).toBe(true);
      expect(input.centered).toBe(false);
      expect(input.read()).toEqual({ throttle: 0, yaw: 0, forward: 0, right: 0, wheel: 0 });
    }

    rc.status = 'connected';
    rc.sticks = { ...centered };
    input.update();
    expect(input.lost).toBe(false);
    expect(input.centered).toBe(true);
  });

  it('pasa al teclado si se desconecta a propósito o se elige esa opción', () => {
    const { rc, input } = setup();
    rc.sticks = { ...centered };
    input.update();
    rc.sticks = null;
    rc.status = 'idle';
    input.update();
    expect(input.source).toBe('keyboard');

    rc.sticks = { ...centered };
    input.update();
    rc.sticks = null;
    rc.status = 'error';
    input.useKeyboard();
    input.update();
    expect(input.source).toBe('keyboard');
    expect(input.lost).toBe(false);
  });
});
