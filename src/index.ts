// Daily cron worker: builds a report and emails it.
// Requires secret RESEND_API_KEY (set with: npx wrangler secret put RESEND_API_KEY)

interface Report {
  subject: string;
  text: string;
}

async function buildReport(): Promise<Report> {
  // TODO: replace with real stock checks
  const date = new Date().toISOString().slice(0, 10);
  return {
    subject: `Check stocks — ${date}`,
    text: `Daily check ran on ${date}.\n\n(Stock logic not implemented yet.)`,
  };
}

async function sendEmail(env: Env, { subject, text }: Report): Promise<void> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [env.EMAIL_TO], subject, text }),
  });
  if (!res.ok) throw new Error(`Email failed: ${res.status} ${await res.text()}`);
}

export default {
  async scheduled(_controller, env, _ctx): Promise<void> {
    const report = await buildReport();
    await sendEmail(env, report);
    console.log("Email sent:", report.subject);
  },

  // Manual trigger for testing: GET /run?key=<RUN_KEY secret>
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/run" && env.RUN_KEY && url.searchParams.get("key") === env.RUN_KEY) {
      const report = await buildReport();
      await sendEmail(env, report);
      return new Response("Sent\n");
    }
    return new Response("check-stocks worker\n");
  },
} satisfies ExportedHandler<Env>;
