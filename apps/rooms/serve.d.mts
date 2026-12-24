export function roomService(options: {
  port: number;
  secret: string;
  site: string;
  folder: string;
}): { command: string; args: string[]; cwd: string; env: Record<string, string> };
