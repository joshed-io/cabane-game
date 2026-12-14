import { useEffect, useState } from 'react';
import { Interactable, Box, Face, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture } from '../../game/textures';
export default function Clock({ p, style }: LookProps) {
  const [now, set] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => set(Date.now()), 10000);
    return () => clearInterval(timer);
  }, []);
  const time = new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const tex = useTexture(
    () =>
      drawnTexture(120, 72, time, (ctx) => {
        ctx.fillStyle = '#192e29';
        ctx.fillRect(0, 0, 120, 72);
        ctx.fillStyle = '#ffedaf';
        ctx.textAlign = 'center';
        ctx.font = 'bold 30px monospace';
        ctx.fillText(time, 60, 46, 110);
      }),
    [time],
  );
  return (
    <Interactable p={p}>
      <Box at={[0, 0, 0.03]} size={[0.6, 0.38, 0.06]} color={style.wood} />
      <Face size={[0.54, 0.32]} at={[0, 0, 0.065]} map={tex} />
    </Interactable>
  );
}
