import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MACHINE,
  MACHINE_STORAGE_KEY,
  loadMachine,
  saveMachine,
  validateMachine,
  type MachineStorage,
} from '../src/printer/machine';

function fakeStorage(initial: Record<string, string> = {}): MachineStorage {
  const data = { ...initial };
  return {
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

describe('printer settings', () => {
  it('default to the P2S with a 0.4 mm nozzle', () => {
    expect(loadMachine(fakeStorage())).toEqual({
      printer: 'p2s',
      nozzle: '0.4',
      plate: 'Textured PEI Plate',
      buildWidth: 256,
      buildDepth: 256,
      buildHeight: 256,
    });
  });

  it('round-trip through storage', () => {
    const storage = fakeStorage();
    const machine = {
      printer: 'x1c' as const,
      nozzle: '0.6' as const,
      plate: 'High Temp Plate' as const,
      buildWidth: 300,
      buildDepth: 250,
      buildHeight: 320,
    };
    saveMachine(storage, machine);
    expect(loadMachine(storage)).toEqual(machine);
  });

  it('clamp sizes, round them and replace unusable values', () => {
    expect(
      validateMachine({ nozzle: '1.0', plate: 'Cool Plate', buildWidth: 9999, buildDepth: 12.4, buildHeight: 'tall' }),
    ).toEqual({
      printer: 'p2s',
      nozzle: '0.4',
      plate: 'Textured PEI Plate',
      buildWidth: 500,
      buildDepth: 100,
      buildHeight: 256,
    });
    expect(validateMachine({ buildWidth: 180.6 }).buildWidth).toBe(181);
  });

  it('keep settings saved before the plate was added', () => {
    const old = JSON.stringify({ nozzle: '0.6', buildWidth: 256, buildDepth: 256, buildHeight: 256 });
    const machine = loadMachine(fakeStorage({ [MACHINE_STORAGE_KEY]: old }));
    expect(machine.nozzle).toBe('0.6');
    expect(machine.plate).toBe('Textured PEI Plate');
  });

  it('survive corrupt storage', () => {
    expect(loadMachine(fakeStorage({ [MACHINE_STORAGE_KEY]: 'not json' }))).toEqual(DEFAULT_MACHINE);
    expect(loadMachine(fakeStorage({ [MACHINE_STORAGE_KEY]: '[1]' }))).toEqual(DEFAULT_MACHINE);
    expect(loadMachine(fakeStorage({ [MACHINE_STORAGE_KEY]: 'null' }))).toEqual(DEFAULT_MACHINE);
  });

  it('do not throw when storage refuses to save', () => {
    const storage: MachineStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(() => saveMachine(storage, { ...DEFAULT_MACHINE })).not.toThrow();
  });
});
