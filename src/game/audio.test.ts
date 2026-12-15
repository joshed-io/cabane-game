import { expect, it } from 'vitest';
import { overlap } from './audio';

it('blends each channel across encoder padding without changing the middle', () => {
  const channels = [1, -1].map(value => new Float32Array(4000).fill(value, 30, 3970));
  const start = overlap({
    sampleRate: 1000, numberOfChannels: 2, length: 4000,
    getChannelData: (i: number) => channels[i]!,
  } as AudioBuffer);
  expect(start).toBe(0.45);
  for (const data of channels) {
    expect(data[2000]).toBe(data[450]);
    expect(data[3999]).toBeCloseTo(data[450]!, 4);
    expect(Math.abs(data[3970]!)).toBeGreaterThan(0.98);
  }
});
