import 'server-only';

/** Hosts end long requests. The browser reconnects by itself. */
const LONGEST = 4 * 60 * 1000;
/** Some networks drop a connection that says nothing. */
const QUIET = 15_000;

/**
 * Server-sent events from something that is looked at again and again. Each event is the whole
 * state, so a browser that reconnects has missed nothing. Ends when `look` returns null, or
 * after a state for which `last` is true.
 */
export function eventStream<State>(
  request: Request,
  every: number,
  look: () => Promise<State | null>,
  last: (state: State) => boolean = () => false,
): Response {
  const text = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const ends = Date.now() + LONGEST;
      let sent = '';
      let spoke = Date.now();
      try {
        while (!request.signal.aborted && Date.now() < ends) {
          const state = await look();
          if (state === null) break;
          const news = JSON.stringify(state);
          if (news !== sent || Date.now() - spoke > QUIET) {
            controller.enqueue(
              text.encode(news === sent ? ': still here\n\n' : `data: ${news}\n\n`),
            );
            spoke = Date.now();
          }
          sent = news;
          if (last(state)) break;
          await new Promise((done) => setTimeout(done, every));
        }
        controller.close();
      } catch {
        // The browser left between the check and the write.
      }
    },
  });
  return new Response(stream, {
    headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store' },
  });
}
