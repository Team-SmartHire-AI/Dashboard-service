import { API_ROUTES } from "../../shared/constants/routes.constants";
import { ERROR_CODES } from "../../shared/constants/error-codes.constants";
import { DashboardMessage } from "../../shared/messages/dashboard.messages";
import { DashboardError } from "../../shared/errors/app.error";
import { z } from "zod";
import { account, recruitment, interviews } from "../../domain/entities/dashboard.entity";
import type { Accounts, Sources } from "../../application/interfaces/dashboard.interface";
import { DashboardSigner } from "../security/dashboard-token";
import type { Config } from "../config/env";

class HttpReader {
  constructor(
    protected readonly config: Pick<
      Config,
      | "IDENTITY_SERVICE_URL"
      | "RECRUITER_SERVICE_URL"
      | "INTERVIEW_SERVICE_URL"
      | "DASHBOARD_TIMEOUT_MS"
      | "DASHBOARD_PRIVATE_KEY"
      | "DASHBOARD_TOKEN_TTL_SECONDS"
    >
  ) {}
  protected async read<T>(
    url: string,
    schema: z.ZodType<T>,
    authorization: string,
    requestId: string
  ) {
    try {
      const res = await fetch(url, {
        headers: { authorization, "x-request-id": requestId, accept: "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(this.config.DASHBOARD_TIMEOUT_MS)
      });
      if (res.status !== 200) {
        await res.body?.cancel();
        return { status: res.status, data: null };
      }
      const body = z.object({ success: z.literal(true), data: schema }).parse(await res.json());
      return { status: res.status, data: body.data };
    } catch {
      return { status: 502, data: null };
    }
  }
}
export class IdentityReader extends HttpReader implements Accounts {
  async current(authorization: string, requestId: string) {
    const result = await this.read(
      this.config.IDENTITY_SERVICE_URL + API_ROUTES.IDENTITY,
      account,
      authorization,
      requestId
    );
    if (result.status === 401)
      throw new DashboardError(401, ERROR_CODES.UNAUTHORIZED, DashboardMessage.UNAUTHORIZED);
    if (result.status === 403)
      throw new DashboardError(403, ERROR_CODES.FORBIDDEN, DashboardMessage.FORBIDDEN);
    if (!result.data)
      throw new DashboardError(502, ERROR_CODES.BAD_GATEWAY, DashboardMessage.IDENTITY_UNAVAILABLE);
    return result.data.user;
  }
}
export class ActivityReader extends HttpReader implements Sources {
  private readonly signer = new DashboardSigner(
    this.config.DASHBOARD_PRIVATE_KEY,
    this.config.DASHBOARD_TOKEN_TTL_SECONDS
  );
  async load(id: string, requestId: string, stream?: "applications" | "interviews") {
    const [activity, schedules] = await Promise.all([
      stream === "interviews" ? null : this.recruitment(id, requestId),
      stream === "applications" ? null : this.schedule(id, requestId)
    ]);
    return {
      jobs: activity?.jobs ?? null,
      applications: activity?.applications ?? null,
      interviews: schedules?.interviews ?? null
    };
  }
  private async recruitment(id: string, requestId: string) {
    const token = await this.signer.bearer(id, "recruitment-service");
    const result = await this.read(
      this.config.RECRUITER_SERVICE_URL + API_ROUTES.RECRUITMENT,
      recruitment,
      token,
      requestId
    );
    this.check(result, id);
    if (result.data?.applications?.some((row) => row.candidate_id !== id))
      throw new DashboardError(502, ERROR_CODES.BAD_GATEWAY, DashboardMessage.INVALID_OWNER);
    return result.data;
  }
  private async schedule(id: string, requestId: string) {
    const token = await this.signer.bearer(id, "interview-service");
    const result = await this.read(
      this.config.INTERVIEW_SERVICE_URL + API_ROUTES.INTERVIEWS,
      interviews,
      token,
      requestId
    );
    this.check(result, id);
    return result.data;
  }
  private check(result: { status: number; data: { candidate_id: string } | null }, id: string) {
    if ([401, 403].includes(result.status) || (result.data && result.data.candidate_id !== id))
      throw new DashboardError(502, ERROR_CODES.BAD_GATEWAY, DashboardMessage.ACCESS_DENIED);
  }
}
