import { DashboardError } from "../../shared/errors/app.error";
import { DashboardCloseCode, DashboardEvent } from "../../shared/constants/events.constants";
import { API_ROUTES } from "../../shared/constants/routes.constants";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import type { CandidateDashboard } from "../../application/use-cases/candidate-dashboard.use-case";

export class LiveDashboard {
  private readonly sockets = new Map<WebSocket, string>();
  private readonly wss = new WebSocketServer({
    noServer: true,
    maxPayload: 8192,
    perMessageDeflate: false
  });
  attach(server: Server, origin: string, dashboard: Pick<CandidateDashboard, "authorize">) {
    server.on("upgrade", (req, socket, head) => {
      if (
        req.url !== API_ROUTES.LIVE ||
        req.headers.origin !== origin ||
        this.wss.clients.size >= 2000
      ) {
        socket.destroy();
        return;
      }
      this.wss.handleUpgrade(req, socket, head, (ws) => {
        let deadline = setTimeout(() => ws.terminate(), 7000);
        ws.on("error", () => ws.terminate());
        let heartbeat: NodeJS.Timeout | undefined;
        let alive = true;
        ws.on("pong", () => {
          alive = true;
        });
        ws.on("close", () => {
          clearTimeout(deadline);
          clearInterval(heartbeat);
          this.sockets.delete(ws);
        });
        ws.once("message", async (raw, binary) => {
          ws.on("message", () => ws.close(DashboardCloseCode.POLICY_VIOLATION));
          if (binary) return ws.close(DashboardCloseCode.POLICY_VIOLATION);
          try {
            const user = await dashboard.authorize(raw.toString(), randomUUID());
            if (ws.readyState !== WebSocket.OPEN) return;
            clearTimeout(deadline);
            deadline = setTimeout(() => ws.close(DashboardCloseCode.NORMAL), 300000);
            this.sockets.set(ws, user.id);
            ws.send(JSON.stringify({ type: DashboardEvent.CONNECTED }));
            heartbeat = setInterval(() => {
              if (!alive) return ws.terminate();
              alive = false;
              ws.ping();
            }, 25000);
          } catch (error) {
            const denied =
              error instanceof DashboardError && (error.status === 401 || error.status === 403);
            ws.close(
              denied ? DashboardCloseCode.POLICY_VIOLATION : DashboardCloseCode.SERVER_ERROR
            );
          }
        });
      });
    });
  }
  notify(id?: string) {
    for (const [ws, owner] of this.sockets)
      if ((!id || owner === id) && ws.readyState === WebSocket.OPEN)
        ws.send(JSON.stringify({ type: DashboardEvent.UPDATED }));
  }
  close() {
    for (const ws of this.wss.clients) ws.terminate();
    this.wss.close();
  }
}
