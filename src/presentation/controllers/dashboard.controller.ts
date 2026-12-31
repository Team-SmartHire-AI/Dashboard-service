import { DashboardMessage } from "../../shared/messages/dashboard.messages";
import type { Request, Response } from "express";
import { randomUUID } from "node:crypto";
import type { CandidateDashboard } from "../../application/use-cases/candidate-dashboard.use-case";
import { ApiResponse } from "../../shared/responses/api-response";
export class DashboardController {
  constructor(
    private readonly dashboard: Pick<CandidateDashboard, "load">,
    private readonly brokerReady: () => boolean
  ) {}
  readonly get = async (req: Request, res: Response) => {
    res.set("Cache-Control", "private, no-store");
    const header = req.get("x-request-id") ?? "";
    const requestId = /^[\w.:-]{1,128}$/.test(header) ? header : randomUUID();
    res.set("X-Request-ID", requestId);

    const data = await this.dashboard.load(req.get("authorization") ?? "", requestId);
    res.json(
      ApiResponse.success(DashboardMessage.SUCCESS, { ...data, degraded: !this.brokerReady() })
    );
  };
}
