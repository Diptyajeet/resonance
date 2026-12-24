/** A comment, as the browser needs it. */
export interface Note {
  id: string;
  userId: string;
  name: string;
  /** Seconds from the start. */
  moment: number;
  text: string;
}

/** How long a comment stays in view after its moment. */
const SHOWN = 5;

/** The comment to show at this time: the latest one whose moment has just passed. */
export const noteAt = (notes: Note[], time: number): Note | undefined =>
  notes.findLast(({ moment }) => moment <= time && time < moment + SHOWN);
