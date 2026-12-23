import { createTransport, type Transporter } from 'nodemailer';

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
  from: string;
}

/** Reads SMTP settings from env. Returns null when SMTP_HOST is unset (dev: log links). */
export function getSmtpConfig(env: NodeJS.ProcessEnv = process.env): SmtpConfig | null {
  const host = env.SMTP_HOST?.trim();
  if (!host) return null;
  const port = Number(env.SMTP_PORT ?? 587);
  const user = env.SMTP_USER?.trim() || undefined;
  const secure = env.SMTP_SECURE ? env.SMTP_SECURE === 'true' : port === 465;
  return {
    host,
    port: Number.isFinite(port) && port > 0 ? port : 587,
    secure,
    user,
    pass: env.SMTP_PASS ?? undefined,
    from: env.MAIL_FROM?.trim() || user || 'no-reply@localhost',
  };
}

function createTransporter(cfg: SmtpConfig): Transporter {
  return createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: cfg.user ? { user: cfg.user, pass: cfg.pass ?? '' } : undefined,
  });
}

async function deliver(cfg: SmtpConfig, to: string, subject: string, text: string, link?: string): Promise<void> {
  const body = link ? `${text}\n\n${link}` : text;
  await createTransporter(cfg).sendMail({ from: cfg.from, to, subject, text: body });
}

function sendOrLog(cfg: SmtpConfig | null, email: string, subject: string, text: string, link: string): void {
  if (!cfg) {
    console.log(`[mail] ${subject} for ${email}:\n${link}`);
    return;
  }
  void deliver(cfg, email, subject, text, link).catch((err) => console.error('[mail] SMTP send failed:', err));
}

export function sendPasswordResetEmail(email: string, link: string): void {
  sendOrLog(getSmtpConfig(), email, 'Reset password Fight Finder', 'Klik link untuk reset password:', link);
}

export function sendEmailVerificationEmail(email: string, link: string): void {
  sendOrLog(getSmtpConfig(), email, 'Verifikasi email Fight Finder', 'Klik link untuk verifikasi email:', link);
}