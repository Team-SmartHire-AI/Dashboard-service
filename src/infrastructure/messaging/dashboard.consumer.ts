import { DashboardEvent } from "../../shared/constants/events.constants";
import { DashboardMessage } from "../../shared/messages/dashboard.messages";
import type { DashboardChange } from "../../application/dtos/dashboard-change.dto";
import { connect } from "amqp-connection-manager";
import type { ConfirmChannel, ConsumeMessage } from "amqplib";
import { z } from "zod";
const queue = DashboardEvent.QUEUE;
const dead = queue + ".dead";
const bindings: Record<string, string[]> = {
  [DashboardEvent.RECRUITMENT]: [
    DashboardEvent.APPLICATION_PREFIX + "#",
    DashboardEvent.JOB_PREFIX + "#"
  ],
  [DashboardEvent.INTERVIEW]: [DashboardEvent.INTERVIEW_PREFIX + "#"]
};
const change = z.object({
  eventId: z.uuid(),
  version: z.number().int().positive(),
  data: z.object({ candidateId: z.uuid().optional() })
});
export function parseChange(msg: Pick<ConsumeMessage, "content" | "fields">): DashboardChange {
  const { exchange, routingKey } = msg.fields;
  const stream =
    exchange === DashboardEvent.INTERVIEW && routingKey.startsWith(DashboardEvent.INTERVIEW_PREFIX)
      ? "interviews"
      : exchange === DashboardEvent.RECRUITMENT &&
          routingKey.startsWith(DashboardEvent.APPLICATION_PREFIX)
        ? "applications"
        : exchange === DashboardEvent.RECRUITMENT &&
            routingKey.startsWith(DashboardEvent.JOB_PREFIX)
          ? "jobs"
          : null;
  if (!stream) throw Error(DashboardMessage.UNEXPECTED_EVENT);
  const event = change.parse(JSON.parse(msg.content.toString()));
  if (stream !== "jobs" && !event.data.candidateId) throw Error(DashboardMessage.MISSING_OWNER);
  return {
    id: stream === "jobs" ? undefined : event.data.candidateId,
    stream,
    version: event.version,
    eventId: event.eventId
  };
}
export function subscribe(
  url: string,
  apply: (event: ReturnType<typeof parseChange>) => Promise<void>
) {
  let subscribed = false;
  const connection = connect([url], { reconnectTimeInSeconds: 5 });
  connection.on("disconnect", () => {
    subscribed = false;
  });
  const channel = connection.createChannel({
    setup: async (ch: ConfirmChannel) => {
      await ch.assertQueue(queue, { durable: true });
      await ch.assertQueue(dead, { durable: true, messageTtl: 86400000 });
      for (const [exchange, keys] of Object.entries(bindings)) {
        await ch.assertExchange(exchange, "topic", { durable: true });
        for (const key of keys) await ch.bindQueue(queue, exchange, key);
      }
      ch.on("close", () => {
        subscribed = false;
      });
      await ch.prefetch(5);
      await ch.consume(queue, async (msg) => {
        if (!msg) {
          subscribed = false;
          return;
        }
        try {
          let event;
          try {
            event = parseChange(msg);
          } catch {
            event = null;
          }
          if (event)
            for (let attempt = 0; attempt < 3; attempt++) {
              try {
                await apply(event);
                ch.ack(msg);
                return;
              } catch {
                if (attempt < 2)
                  await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
              }
            }
          // Confirm the sanitized failure report before acknowledging the original.
          await new Promise<void>((resolve, reject) =>
            ch.sendToQueue(
              dead,
              Buffer.from(
                JSON.stringify({
                  eventId: event?.eventId ?? msg.properties.messageId ?? null,
                  type: msg.fields.routingKey,
                  reason: event ? DashboardEvent.FAILED : DashboardEvent.INVALID,
                  failedAt: new Date()
                })
              ),
              { persistent: true },
              (err) => (err ? reject(err) : resolve())
            )
          );
          ch.ack(msg);
        } catch {
          await ch.close().catch(() => {});
        }
      });
      subscribed = true;
    }
  });
  channel.on("error", () => console.warn(DashboardMessage.SUBSCRIPTION_FAILED));
  return { ready: () => connection.isConnected() && subscribed, close: () => connection.close() };
}
