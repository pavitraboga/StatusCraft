// Sending email over SMTP, the protocol every mail provider speaks.
//   Local:      SMTP_URL=smtp://localhost:1025  (Mailpit catches everything)
//   Production: any SMTP provider, e.g. smtps://user:password@smtp.example.com:465

import nodemailer, { type Transporter } from "nodemailer";

const g = globalThis as unknown as { mailer?: Transporter };

function mailer() {
  const raw = process.env.SMTP_URL;
  if (!raw) throw new Error("SMTP_URL is not set. Copy it from .env.example to .env.local.");
  if (!g.mailer) {
    const url = new URL(raw);
    const secure = url.protocol === "smtps:"; // TLS from the first byte (port 465)
    g.mailer = nodemailer.createTransport({
      host: url.hostname,
      port: Number(url.port) || (secure ? 465 : 587),
      secure,
      auth: url.username
        ? { user: decodeURIComponent(url.username), pass: decodeURIComponent(url.password) }
        : undefined,
      // Never hang a worker slot on a dead mail server.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }
  return g.mailer;
}

export async function sendEmail(msg: { to: string; subject: string; text: string; html: string }) {
  await mailer().sendMail({
    from: process.env.MAIL_FROM ?? "StatusCraft <alerts@statuscraft.local>",
    ...msg,
  });
}
