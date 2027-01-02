import { once } from "node:events";
import { expect, test } from "vitest";
import { createApp } from "../../src/app";
import { API_ROUTES } from "../../src/shared/constants/routes.constants";

test.each([
  [true, true, 200, false],
  [true, false, 200, true],
  [false, true, 503, true],
  [false, false, 503, true]
] as const)(
  "readiness with database=%s and broker=%s",
  async (database, broker, status, degraded) => {
    const app = createApp(
      {
        load: async () => {
          throw Error("Unexpected dashboard read");
        }
      },
      async () => ({ database, broker }),
      () => broker
    );
    const server = app.listen(0, "127.0.0.1");
    try {
      await once(server, "listening");
      const addr = server.address();
      if (!addr || typeof addr === "string") throw Error("Missing address");
      const res = await fetch("http://127.0.0.1:" + addr.port + API_ROUTES.READY);
      expect(res.status).toBe(status);
      expect(await res.json()).toEqual({ ready: database, broker, database, degraded });
    } finally {
      server.close();
    }
  }
);
