import { z } from 'zod';
import { route } from '@/server/http';
import { MOST_BYTES, PART_BYTES, partLinks, startUpload } from '@/server/uploads';

export const POST = route(
  {
    who: 'member',
    limit: { name: 'upload', max: 40, seconds: 3600 },
    body: z.object({
      fileName: z.string().trim().min(1, 'The file has no name.').max(200),
      bytes: z
        .int()
        .positive('The file is empty.')
        .max(MOST_BYTES, 'The file is larger than 40 MB.'),
      ownsRights: z.literal(true, 'Confirm that you may use this track.'),
    }),
  },
  async ({ db, user, body }) => {
    const id = await startUpload(db, user, body.fileName, body.bytes);
    return { id, partBytes: PART_BYTES, links: await partLinks(db, user.id, id) };
  },
);
