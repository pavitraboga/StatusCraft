// What an alert SAYS. Pure functions: data in, text out. No sending here,
// which makes the wording easy to test and to change.

import { formatDuration, formatTime } from "@/lib/format";
import type { AlertEvent } from "./outbox";

export interface AlertContext {
  event: AlertEvent;
  monitor: { id: string; name: string; url: string } | null; // null for tests
  incident: { id: string; startedAt: Date; resolvedAt: Date | null; cause: string } | null;
}

export function appUrl() {
  const url = process.env.APP_URL ?? process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
  return url.replace(/\/+$/, "");
}

const utc = (d: Date) => formatTime(d.getTime(), { local: false });

function downFor(ctx: AlertContext) {
  const i = ctx.incident;
  return i?.resolvedAt ? formatDuration(i.resolvedAt.getTime() - i.startedAt.getTime()) : null;
}

/** One line: email subject, webhook `text`, worker log. */
export function headline(ctx: AlertContext) {
  const name = ctx.monitor?.name ?? "Monitor";
  if (ctx.event === "down") return `Down: ${name}`;
  if (ctx.event === "recovered") return `Recovered: ${name} (down for ${downFor(ctx)})`;
  return "Test alert from StatusCraft";
}

function monitorLink(ctx: AlertContext) {
  return ctx.monitor ? `${appUrl()}/dashboard/monitors/${ctx.monitor.id}` : `${appUrl()}/dashboard`;
}

/** The facts, as label/value pairs, shared by the text and HTML versions. */
function facts(ctx: AlertContext): [string, string][] {
  const { monitor, incident } = ctx;
  if (!monitor || !incident) {
    return [["Sent", utc(new Date())]];
  }
  const rows: [string, string][] = [["URL", monitor.url], ["Cause", incident.cause]];
  rows.push(["Down since", utc(incident.startedAt)]);
  if (incident.resolvedAt) rows.push(["Back up at", utc(incident.resolvedAt)]);
  return rows;
}

function lede(ctx: AlertContext) {
  const name = ctx.monitor?.name ?? "";
  if (ctx.event === "down") {
    return `${name} is down. We confirmed it with a second check a few seconds later. You'll get one more message when it recovers.`;
  }
  if (ctx.event === "recovered") {
    return `${name} is answering again after ${downFor(ctx)} down.`;
  }
  return "Alerts are working. This is what you'll get when a monitor goes down or recovers.";
}

export function emailMessage(ctx: AlertContext) {
  const subject = headline(ctx);
  const link = monitorLink(ctx);
  const settings = `${appUrl()}/dashboard/alerts`;
  const rows = facts(ctx);
  const width = Math.max(...rows.map(([k]) => k.length)) + 2;

  const text = [
    lede(ctx),
    "",
    ...rows.map(([k, v]) => `${`${k}:`.padEnd(width)}${v}`),
    "",
    `Open in StatusCraft: ${link}`,
    "",
    "--",
    `You get these because email alerts are on. Change it at ${settings}`,
  ].join("\n");

  // Email HTML is stuck in 2005: tables and inline styles are what every
  // mail app renders reliably. Escape every value: a monitor named
  // "<script>" must arrive as text, not as markup.
  const tone = ctx.event === "down" ? "#d6342c" : ctx.event === "recovered" ? "#1f9d55" : "#5b6472";
  const label = ctx.event === "down" ? "DOWN" : ctx.event === "recovered" ? "RECOVERED" : "TEST";
  const mono = "'IBM Plex Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
  const sans = "'IBM Plex Sans',-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const html = `<!doctype html>
<html><body style="margin:0;padding:24px;background:#f4f5f7;font-family:${sans};color:#16191f">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:8px;border-left:3px solid ${tone}">
<tr><td style="padding:24px 24px 8px">
<div style="font-family:${mono};font-size:11px;letter-spacing:.08em;color:${tone};font-weight:600">${label}</div>
<h1 style="margin:6px 0 10px;font-size:20px;line-height:1.3">${escapeHtml(ctx.monitor?.name ?? "StatusCraft alerts")}</h1>
<p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#3d4450">${escapeHtml(lede(ctx))}</p>
</td></tr>
<tr><td style="padding:0 24px 16px">
<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:13px;line-height:1.5">
${rows
  .map(
    ([k, v]) =>
      `<tr><td style="padding:3px 16px 3px 0;color:#6b7280;white-space:nowrap;vertical-align:top">${escapeHtml(k)}</td><td style="padding:3px 0;font-family:${mono};word-break:break-all">${escapeHtml(v)}</td></tr>`,
  )
  .join("\n")}
</table>
</td></tr>
<tr><td style="padding:0 24px 24px">
<a href="${escapeHtml(link)}" style="display:inline-block;padding:9px 14px;background:#16191f;color:#ffffff;text-decoration:none;border-radius:6px;font-size:13px;font-weight:500">Open in StatusCraft</a>
</td></tr>
</table>
<p style="max-width:520px;margin:16px auto 0;font-size:12px;color:#6b7280">You get these because email alerts are on. <a href="${escapeHtml(settings)}" style="color:#6b7280">Alert settings</a></p>
</body></html>`;

  return { subject, text, html };
}

/**
 * The JSON we POST to a webhook. `text` and `content` hold the same one-line
 * summary: Slack's incoming webhooks show `text`, Discord's show `content`,
 * so the same URL field works for both. Everything else is for your own code.
 */
export function webhookPayload(ctx: AlertContext) {
  const summary = `${ctx.event === "down" ? "🔴" : ctx.event === "recovered" ? "🟢" : "🔔"} ${headline(ctx)}`;
  const i = ctx.incident;
  return {
    event: ctx.event === "test" ? "test" : `monitor.${ctx.event}`,
    text: summary,
    content: summary,
    monitor: ctx.monitor && { ...ctx.monitor, dashboardUrl: monitorLink(ctx) },
    incident: i && {
      id: i.id,
      cause: i.cause,
      startedAt: i.startedAt.toISOString(),
      resolvedAt: i.resolvedAt?.toISOString() ?? null,
      durationSeconds: i.resolvedAt
        ? Math.round((i.resolvedAt.getTime() - i.startedAt.getTime()) / 1000)
        : null,
    },
    sentAt: new Date().toISOString(),
  };
}
export type WebhookPayload = ReturnType<typeof webhookPayload>;

function escapeHtml(s: string) {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
