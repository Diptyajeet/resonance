import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import { readTicket, signTicket, type TicketOf } from '@resonance/shared/tickets';

const ticket: TicketOf<'enter'> = {
  k: 'enter',
  room: 'room',
  who: 'ada',
  name: 'Ada 🎧 Lovelace',
  maker: true,
  piece: { id: 'song', duration: 60 },
  made: 0,
  ends: 1000,
};

it('comes back as it was signed, in characters a protocol name may have', async () => {
  const text = await signTicket('secret', ticket);
  expect(text).toMatch(/^[\w.-]+$/);
  expect(await readTicket('secret', text, 'enter', 'room', 500)).toEqual(ticket);
});

it('is worth nothing late, in another room, for another use or with another secret', async () => {
  const text = await signTicket('secret', ticket);
  expect(await readTicket('secret', text, 'enter', 'room', 1001)).toBeNull();
  expect(await readTicket('secret', text, 'enter', 'other', 500)).toBeNull();
  expect(await readTicket('secret', text, 'piece', 'room', 500)).toBeNull();
  expect(await readTicket('guess', text, 'enter', 'room', 500)).toBeNull();
});

it('is worth nothing after any change', async () => {
  const text = await signTicket('secret', ticket);
  await fc.assert(
    fc.asyncProperty(fc.nat(text.length - 1), fc.constantFrom('A', 'z', '9', '.'), async (i, c) => {
      const changed = text.slice(0, i) + c + text.slice(i + 1);
      const read = await readTicket('secret', changed, 'enter', 'room', 500);
      // The last letter of a signature has bits that mean nothing.
      if (changed !== text && i < text.length - 1) expect(read).toBeNull();
    }),
  );
  expect(await readTicket('secret', '', 'enter', 'room', 500)).toBeNull();
});
