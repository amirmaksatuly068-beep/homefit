// Supabase Auth settings for email sign-in: site address, allowed return links, the email with a link and a code.
// Shared by tools/auth-config.mjs and the control panel («Почта для входа»).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SITE = 'https://homefit-ai-coach.netlify.app';

/** Settings that do not need a custom email sender. */
export function linkSettings(site = SITE) {
  const host = new URL(site).host;
  return {
    site_url: site,
    // production, Netlify previews of pull requests (pr-12--site.netlify.app), local development and e2e
    uri_allow_list: [`${site}/**`, `https://*--${host}/**`, 'http://localhost:8081/**', 'http://127.0.0.1:4173/**'].join(','),
    mailer_otp_length: 6,
  };
}

/** Custom email subjects and template (Supabase allows them only with a custom email sender). */
export function templateSettings() {
  const template = fs.readFileSync(path.join(ROOT, 'supabase', 'auth', 'email-template.html'), 'utf8');
  return {
    mailer_subjects_magic_link: 'HomeFit: код для входа / sign-in code',
    mailer_subjects_confirmation: 'HomeFit: код для входа / sign-in code',
    mailer_subjects_email_change: 'HomeFit: подтверди почту / confirm your email',
    mailer_templates_magic_link_content: template,
    mailer_templates_confirmation_content: template,
    mailer_templates_email_change_content: template,
  };
}

/** Brevo SMTP relay (free plan: 300 emails a day). */
export const BREVO = { host: 'smtp-relay.brevo.com', port: 587 };

export function smtpSettings({ login, key, sender }) {
  return {
    smtp_host: BREVO.host,
    smtp_port: String(BREVO.port),
    smtp_user: login,
    smtp_pass: key,
    smtp_admin_email: sender,
    smtp_sender_name: 'HomeFit',
    // the built-in sender allowed 2 emails an hour; with our own sender allow a normal amount
    rate_limit_email_sent: 60,
  };
}
