/** The "Allow this app?" page. Server-rendered so it needs no JavaScript to work. */
import { CURSOR_APP_URI, isLoopbackUri, type Client } from "./clients.ts";

/** Every value on the page passes through this: much of it is chosen by the app asking. */
function escapeHtml(value: string): string {
  const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return value.replace(/[&<>"']/g, (character) => entities[character]);
}

function htmlPage(status: number, title: string, body: string): Response {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)} · Flick</title>
<link rel="stylesheet" href="/tokens.css">
<link rel="stylesheet" href="/oauth.css">
<script src="/js/theme.js"></script>
</head>
<body>
<main>
<h1>${escapeHtml(title)}</h1>
${body}
</main>
</body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      // No framing, so another site cannot hide this page under its own button.
      "X-Frame-Options": "DENY",
      // No "form-action" here on purpose: browsers also apply it to the redirect
      // that follows the form, which would block the trip back to some tools.
      "Content-Security-Policy":
        "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'",
      // "same-origin" keeps the address private but still lets the browser send
      // the Origin header with the form, which the CSRF check needs.
      "Referrer-Policy": "same-origin",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export function errorPage(status: number, message: string): Response {
  return htmlPage(
    status,
    "This sign-in didn’t work",
    `<p>${escapeHtml(message)}</p>
<p>Close this window and start again from your app. <a href="/connect">How to connect</a></p>`
  );
}

export interface Consent {
  client: Client;
  redirectUri: string;
  login: string;
  /** Sent back unchanged by the form, including the anti-forgery token. */
  fields: Record<string, string>;
}

export function consentPage({ client, redirectUri, login, fields }: Consent): Response {
  const host = new URL(redirectUri).host;
  const isCursorApp = redirectUri === CURSOR_APP_URI;
  const onThisComputer = isCursorApp || isLoopbackUri(redirectUri);
  const destination = isCursorApp ? "the Grok Build or Cursor app on this computer" : onThisComputer ? `this computer (${host})` : host;
  const source = client.publisher
    ? `Details published by ${escapeHtml(client.publisher)}.`
    : "The app chose this name itself. Flick can’t check it.";
  const warning = onThisComputer
    ? "Any program on this computer could be asking. Allow only if you just started this sign-in."
    : `Allow only if you just started this sign-in and you trust ${escapeHtml(host)}.`;
  const hidden = Object.entries(fields)
    .map(([name, value]) => `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`)
    .join("\n");

  return htmlPage(
    200,
    `Allow ${client.name} to use Flick?`,
    `<p class="quiet">Signed in as <strong>${escapeHtml(login)}</strong>.</p>
<dl>
<div><dt>App</dt><dd><strong>${escapeHtml(client.name)}</strong><span>${source}</span></dd></div>
<div><dt>After you answer, you go back to</dt><dd><strong>${escapeHtml(destination)}</strong><code>${escapeHtml(redirectUri)}</code></dd></div>
</dl>
<p>It can search Flick as you, and its requests count towards your daily limit. It can’t see your keys or change your account. You can disconnect it on your <a href="/account">account page</a>.</p>
<p class="warning">${warning}</p>
<form method="post" action="/oauth/authorize">
${hidden}
<button name="decision" value="deny">Cancel</button>
<button name="decision" value="allow" class="is-primary">Allow</button>
</form>`
  );
}
