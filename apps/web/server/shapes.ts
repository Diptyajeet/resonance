import { z } from 'zod';

export const collectionTitle = z
  .string()
  .trim()
  .min(1, 'Give it a name.')
  .max(60, 'Use 60 characters or fewer.');
