import nodemailer from 'nodemailer';
import MailComposer from 'nodemailer/lib/mail-composer/index.js';

export const mailReady = s => !!(s.smtp.host && s.smtp.user && s.smtp.pass);
export const validEmail = e => /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(e || '');

function message(settings, { to, subject, body, attachments }) {
  const p = settings.profile, addr = settings.smtp.user.includes('@') ? settings.smtp.user : p.email;
  return { from: { name: [p.firstName, p.lastName].filter(Boolean).join(' '), address: addr || p.email || 'me@example.invalid' }, to, subject: subject.replace(/[\r\n]+/g, ' '), text: body, attachments };
}
/** A draft file that Outlook, Apple Mail and Thunderbird open ready to send. */
export const toEml = (settings, mail) => new MailComposer({ ...message(settings, mail), headers: { 'X-Unsent': '1' } }).compile().build();

export async function send(settings, mail, transport) {
  const { host, port, user, pass } = settings.smtp;
  transport ||= nodemailer.createTransport({ host, port: +port, secure: +port === 465, requireTLS: +port !== 465, auth: { user, pass } });
  return transport.sendMail(message(settings, mail));
}
