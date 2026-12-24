import 'server-only';
import type { Db } from './db';
import { tidy } from './gallery';
import { tidyRooms } from './withdraw';

/** Everything that should happen now and then without anybody asking. */
export async function tidyAll(db: Db) {
  const gallery = await tidy(db);
  await tidyRooms(db);
  return gallery;
}
