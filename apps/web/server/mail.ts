import 'server-only';
import { appendFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { PRODUCT_NAME } from '@resonance/shared';
import { dataFolder, isLocal, required } from './env';

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

/** Locally, mail is printed in the terminal and added to `.data/mail.jsonl`. */
export async function sendMail(mail: Mail): Promise<void> {
  if (isLocal()) {
    console.log(`\nMail to ${mail.to}: ${mail.subject}\n${mail.text}\n`);
    await mkdir(dataFolder(), { recursive: true });
    await appendFile(join(dataFolder(), 'mail.jsonl'), `${JSON.stringify(mail)}\n`);
    return;
  }
  const answer = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${required('RESEND_API_KEY')}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ ...mail, from: `${PRODUCT_NAME} <${required('MAIL_FROM')}>` }),
  });
  if (!answer.ok) throw new Error(`The mail service answered ${answer.status}.`);
}
