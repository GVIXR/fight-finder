import { describe, it, expect } from 'vitest';
import { getSmtpConfig } from '../../src/lib/mailer.js';

describe('mailer SMTP config', () => {
  it('returns null when SMTP_HOST is unset', () => {
    expect(getSmtpConfig({})).toBeNull();
    expect(getSmtpConfig({ SMTP_HOST: '' })).toBeNull();
  });

  it('parses host/port/secure/from, defaulting 587 to STARTTLS', () => {
    const cfg = getSmtpConfig({
      SMTP_HOST: 'smtp.example.com',
      SMTP_PORT: '465',
      SMTP_USER: 'u@example.com',
      MAIL_FROM: 'no-reply@example.com',
    });
    expect(cfg).toMatchObject({ host: 'smtp.example.com', port: 465, secure: true, from: 'no-reply@example.com' });
    expect(cfg?.user).toBe('u@example.com');

    const start = getSmtpConfig({ SMTP_HOST: 'smtp.example.com', SMTP_USER: 'u@example.com' });
    expect(start?.port).toBe(587);
    expect(start?.secure).toBe(false);
    expect(start?.from).toBe('u@example.com');
  });

  it('honours SMTP_SECURE and defaults the port for 465', () => {
    const cfg = getSmtpConfig({ SMTP_HOST: 'smtp.example.com', SMTP_PORT: '587', SMTP_SECURE: 'true' });
    expect(cfg?.secure).toBe(true);
    expect(cfg?.port).toBe(587);
  });
});