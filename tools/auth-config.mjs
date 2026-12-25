// Supabase Auth settings for email sign-in (site address, allowed return links, email with link + code).
// Usage: node tools/auth-config.mjs   (token from the panel's local state or SUPABASE_ACCESS_TOKEN; never printed)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const stateFile = path.join(root, 'tools', 'control-panel', 'local-state.json');
const token =
  process.env.SUPABASE_ACCESS_TOKEN ?? (fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')).accessToken : null);
const ref = process.env.SUPABASE_PROJECT_REF ?? 'sxxqktkaeuyyrozwgoob';
const site = process.env.SITE_URL ?? 'https://homefit-ai-coach.netlify.app';
if (!token) {
  console.error('No Supabase access token (paste it in the panel first).');
  process.exit(1);
}

const host = new URL(site).host;
const template = fs.readFileSync(path.join(root, 'supabase', 'auth', 'email-template.html'), 'utf8');
const settings = {
  site_url: site,
  // production, Netlify previews of pull requests (pr-12--site.netlify.app), local development and e2e
  uri_allow_list: [`${site}/**`, `https://*--${host}/**`, 'http://localhost:8081/**', 'http://127.0.0.1:4173/**'].join(','),
  mailer_otp_length: 6,
  mailer_subjects_magic_link: 'HomeFit: код для входа / sign-in code',
  mailer_subjects_confirmation: 'HomeFit: код для входа / sign-in code',
  mailer_subjects_email_change: 'HomeFit: подтверди почту / confirm your email',
  mailer_templates_magic_link_content: template,
  mailer_templates_confirmation_content: template,
  mailer_templates_email_change_content: template,
};

const url = `https://api.supabase.com/v1/projects/${ref}/config/auth`;
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

for (let i = 1; i <= 4; i++) {
  try {
    const current = await fetch(url, { headers }).then((r) => r.json());
    // Supabase allows custom email templates only with a custom email sender (SMTP): until then keep the default email
    // (it contains the link, which works on the website; the code appears once the template below is applied).
    const patch = current.smtp_host
      ? settings
      : Object.fromEntries(
          Object.entries(settings).filter(([k]) => !k.startsWith('mailer_templates_') && !k.startsWith('mailer_subjects_')),
        );
    const r = await fetch(url, { method: 'PATCH', headers, body: JSON.stringify(patch) });
    const body = await r.json().catch(() => ({}));
    if (r.status >= 400 && r.status < 500) {
      console.error(`Rejected: HTTP ${r.status} ${body.message ?? ''}`);
      process.exit(1);
    }
    if (!r.ok) throw new Error(`HTTP ${r.status} ${body.message ?? ''}`);
    console.log('Email template with code:', current.smtp_host ? 'applied' : 'not yet (needs a custom email sender)');
    console.log('Auth settings updated:', {
      site_url: body.site_url,
      uri_allow_list: body.uri_allow_list,
      otp_length: body.mailer_otp_length,
    });
    console.log('Email sender:', body.smtp_host ? 'custom SMTP' : 'built-in (limited: few emails per hour, project team addresses only)');
    process.exit(0);
  } catch (e) {
    console.log(`attempt ${i}: ${e.message}`);
    await new Promise((res) => setTimeout(res, 2000));
  }
}
process.exit(1);
