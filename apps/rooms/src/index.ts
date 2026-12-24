import { ROOM_PROTOCOL } from '@resonance/shared/room';
import { readTicket } from '@resonance/shared/tickets';
import type { ListeningRoom } from './listening-room';

export { ListeningRoom } from './listening-room';

export interface Env {
  ROOMS: DurableObjectNamespace<ListeningRoom>;
  /** Address of the site. Connections from any other page are refused. */
  SITE_URL: string;
  /** Shared with the site. */
  ROOMS_SECRET: string;
}

const refuse = (status: number, message: string) => new Response(message, { status });

/** Checks who may come in. Only then does it wake up the room. */
export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === '/health') return new Response('ok');
    const [, room, action] = /^\/rooms\/([\w-]{1,64})(\/withdraw)?$/.exec(pathname) ?? [];
    if (!room) return refuse(404, 'Not found.');
    if (!env.ROOMS_SECRET || !env.SITE_URL) return refuse(500, 'Not set up.');

    if (action) {
      const given = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
      const ticket = await readTicket(env.ROOMS_SECRET, given, 'withdraw', room, Date.now());
      if (request.method !== 'POST' || !ticket) return refuse(401, 'Not allowed.');
      await env.ROOMS.getByName(room).withdraw(ticket.piece, ticket.made);
      return new Response(null, { status: 204 });
    }

    if (request.headers.get('upgrade') !== 'websocket') return refuse(426, 'WebSocket only.');
    if (request.headers.get('origin') !== env.SITE_URL) return refuse(403, 'Not allowed.');
    const [protocol, given = ''] = (request.headers.get('sec-websocket-protocol') ?? '')
      .split(',')
      .map((part) => part.trim());
    const ticket = await readTicket(env.ROOMS_SECRET, given, 'enter', room, Date.now());
    if (protocol !== ROOM_PROTOCOL || !ticket) return refuse(401, 'Not allowed.');
    // A new set of headers, so that nothing the browser sent is taken for a checked visitor.
    return env.ROOMS.getByName(room).fetch('https://room/', {
      headers: { upgrade: 'websocket', visitor: encodeURIComponent(JSON.stringify(ticket)) },
    });
  },
} satisfies ExportedHandler<Env>;
