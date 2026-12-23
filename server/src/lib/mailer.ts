/** Mail delivery hook. In development the reset link is printed to the server log.
 *  Production: plug in an email/SMTP provider here (do not log secrets in production logs). */
export function sendPasswordResetEmail(email: string, link: string): void {
  console.log(`[mail] password reset for ${email}:\n${link}`);
}

/** Mail delivery hook for email verification. Dev logs the link; production plugs in an email provider. */
export function sendEmailVerificationEmail(email: string, link: string): void {
  console.log(`[mail] email verification for ${email}:\n${link}`);
}