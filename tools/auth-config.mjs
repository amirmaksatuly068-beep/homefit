// Supabase Auth settings for email sign-in (site address, allowed return links, email with link + code).
// Usage: node tools/auth-config.mjs   (token from the panel's local state or SUPABASE_ACCESS_TOKEN; never printed)
// The email sender itself (Brevo SMTP) is connected in the panel: card «Почта для входа».
import fs from 'node:fs';
import path from 'node:path';
import { linkSettings, ROOT, SITE, templateSettings } from './auth-settings.mjs';

const stateFile = path.join(ROOT, 'tools', 'control-panel', 'local-state.json');
const token =
  process.env.SUPABASE_ACCESS_TOKEN ?? (fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')).accessToken : null);
const ref = process.env.SUPABASE_PROJECT_REF ?? 'sxxqktkaeuyyrozwgoob';
if (!token) {
  console.error('No Supabase access token (paste it in the panel first).');
  process.exit(1);
}

const url = `https://api.supabase.com/v1/projects/${ref}/config/auth`;
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

for (let i = 1; i <= 4; i++) {
  try {
    const current = await fetch(url, { headers }).then((r) => r.json());
    // Supabase allows custom email templates only with a custom email sender (SMTP): until then keep the default email
    const patch = { ...linkSettings(process.env.SITE_URL ?? SITE), ...(current.smtp_host ? templateSettings() : {}) };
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
