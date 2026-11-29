// Daily cron worker: checks each position against its buy price and emails
// while any stock is at or above the gain threshold.
// Secrets (npx wrangler secret put <NAME>): RESEND_API_KEY, FINNHUB_API_KEY, RUN_KEY (optional)

interface Position {
  symbol: string;
  buyPrice: number;
  currency: string;
}

interface Result {
  position: Position;
  price: number;
  gainPct: number;
}

interface FailedResult {
  position: Position;
  error: string;
}

interface CheckOutcome {
  results: Result[];
  failed: FailedResult[];
}

interface Report {
  subject: string;
  text: string;
}

const THRESHOLD_PCT = 30;

const fetchPrice = async (env: Env, symbol: string): Promise<number> => {
  const url = new URL("https://finnhub.io/api/v1/quote");
  url.searchParams.set("symbol", symbol);
  url.searchParams.set("token", env.FINNHUB_API_KEY);

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(
      `Quote failed for ${symbol}: ${res.status} ${await res.text()}`,
    );
  }
  const data = (await res.json()) as { c?: number };
  if (!data.c) {
    throw new Error(`No price for ${symbol}`);
  }
  return data.c;
};

const checkPositions = async (env: Env): Promise<CheckOutcome> => {
  const results: Result[] = [];
  const failed: FailedResult[] = [];
  for (const position of env.POSITIONS as Position[]) {
    try {
      const price = await fetchPrice(env, position.symbol);
      const gainPct = ((price - position.buyPrice) / position.buyPrice) * 100;
      results.push({ position, price, gainPct });
    } catch (err) {
      // Isolate transient upstream failures (rate limits, 5xx, network blips)
      // so one bad symbol can't swallow the whole report.
      failed.push({
        position,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return { results, failed };
};

const formatLine = ({ position, price, gainPct }: Result): string =>
  `${position.symbol}: bought ${position.buyPrice} ${position.currency}, now ${price.toFixed(2)} ${position.currency} (${gainPct >= 0 ? "+" : ""}${gainPct.toFixed(2)}%)`;

const buildReport = (
  alerts: Result[],
  all: Result[],
  failed: FailedResult[],
): Report => {
  const symbols = alerts.map((a) => a.position.symbol).join(", ");
  const lines = [
    `These positions reached +${THRESHOLD_PCT}% from your buy price:`,
    ...alerts.map(formatLine),
    "",
    "All positions:",
    ...all.map(formatLine),
  ];
  if (failed.length > 0) {
    lines.push(
      "",
      "Failed to fetch:",
      ...failed.map((f) => `${f.position.symbol}: ${f.error}`),
    );
  }
  return {
    subject: `Stocks up ${THRESHOLD_PCT}%+: ${symbols}`,
    text: lines.join("\n"),
  };
};

const sendEmail = async (
  env: Env,
  { subject, text }: Report,
): Promise<void> => {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [env.EMAIL_TO],
      subject,
      text,
    }),
  });
  if (!res.ok) {
    throw new Error(`Email failed: ${res.status} ${await res.text()}`);
  }
};

const run = async (env: Env): Promise<string> => {
  const { results, failed } = await checkPositions(env);
  const alerts = results.filter((r) => r.gainPct >= THRESHOLD_PCT);
  const summary = [
    ...results.map(formatLine),
    ...failed.map((f) => `${f.position.symbol}: FAILED (${f.error})`),
  ].join("\n");

  if (alerts.length === 0) {
    return `No alerts.\n${summary}`;
  }

  await sendEmail(env, buildReport(alerts, results, failed));
  return `Email sent for ${alerts.length} position(s).\n${summary}`;
};

export default {
  async scheduled(_controller, env): Promise<void> {
    console.log(await run(env));
  },

  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (
      url.pathname === "/run" &&
      env.RUN_KEY &&
      url.searchParams.get("key") === env.RUN_KEY
    ) {
      return new Response(`${await run(env)}\n`);
    }
    return new Response("check-stocks worker\n");
  },
} satisfies ExportedHandler<Env>;
