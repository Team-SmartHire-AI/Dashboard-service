import { once } from "node:events";
import { createServer } from "node:http";
import { expect, test } from "vitest";
import { WebSocket } from "ws";
import { LiveDashboard } from "../../src/presentation/websockets/dashboard.socket";
import { DashboardError } from "../../src/shared/errors/app.error";
import { API_ROUTES } from "../../src/shared/constants/routes.constants";

test.each([
  [401, 1008],
  [403, 1008],
  [502, 1011],
  [500, 1011]
])("reports authorization failure %i with WebSocket code %i", async (status, expected) => {
  const live = new LiveDashboard();
  const server = createServer();
  const origin = "http://localhost:5173";
  live.attach(server, origin, {
    authorize: async () => {
      if (status === 500) throw new Error("Unexpected failure");
      throw new DashboardError(status, "TEST", "Verification failed");
    }
  });
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw Error("Missing address");
    const client = new WebSocket("ws://127.0.0.1:" + address.port + API_ROUTES.LIVE, { origin });
    await once(client, "open");
    const closed = once(client, "close");
    client.send("Bearer test");
    const [code] = await closed;
    expect(code).toBe(expected);
  } finally {
    live.close();
    server.close();
  }
});
