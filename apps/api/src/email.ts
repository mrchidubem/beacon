// Sending email through Resend when a key is set. Without one nothing can be sent, and the delivery is recorded
// as failed with the reason: the delivery log never says "sent" for an email nobody received.
import { type Email, PermanentFailure } from "./alerts.js";

export function emailSender(key: string | undefined, from = "Beacon <alerts@beacon.dev>") {
  return async (m: Email) => {
    if (!key) {
      console.log(JSON.stringify({ email: { to: m.to, subject: m.subject }, note: "not sent: no RESEND_API_KEY" }));
      throw new PermanentFailure("not sent: email isn't set up on this Beacon yet");
    }
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      // a stuck email service mustn't hold the alert loop: give up after 10 s and retry later (World 9, check 9.13)
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({ from, to: [m.to], subject: m.subject, text: m.text }),
    });
    if (!r.ok) throw new Error(`email provider answered ${r.status}`);
  };
}
