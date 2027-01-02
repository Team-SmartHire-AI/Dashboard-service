import { ERROR_CODES } from "../../shared/constants/error-codes.constants";
import { DashboardMessage } from "../../shared/messages/dashboard.messages";
import { DashboardError } from "../../shared/errors/app.error";
import { type Snapshot } from "../../domain/entities/dashboard.entity";
import type { Accounts, Sources } from "../interfaces/dashboard.interface";
import {
  sections,
  type ReadModel,
  type Stored,
  type Section
} from "../../domain/repositories/dashboard.repository";
export class CandidateDashboard {
  private readonly pending = new Map<string, Promise<Snapshot>>();
  constructor(
    private readonly accounts: Accounts,
    private readonly sources: Sources,
    private readonly model: ReadModel,
    private readonly retentionMs = 86400000
  ) {}
  async authorize(authorization: string, requestId: string) {
    if (!/^Bearer \S+$/i.test(authorization))
      throw new DashboardError(401, ERROR_CODES.UNAUTHORIZED, DashboardMessage.UNAUTHORIZED);
    const user = await this.accounts.current(authorization, requestId);
    if (user.role !== "CANDIDATE" || user.status !== "ACTIVE")
      throw new DashboardError(403, ERROR_CODES.FORBIDDEN, DashboardMessage.FORBIDDEN);
    return user;
  }
  private async refresh(id: string, requestId: string, cached: Stored | null) {
    const key = id + ":" + (cached?.revision ?? 0);
    const inflight = this.pending.get(key);
    if (inflight) return inflight;
    const started = new Date();
    const work = this.sources
      .load(id, requestId)
      .then(async (result) => {
        if (sections.some((k) => result[k] !== null))
          await this.model.save(id, result, started, cached?.revision ?? 0);
        return result;
      })
      .finally(() => this.pending.delete(key));
    this.pending.set(key, work);
    return work;
  }
  async load(authorization: string, requestId: string) {
    const user = await this.authorize(authorization, requestId);
    const cached = await this.model.find(user.id);
    const data = {
      ...(cached?.fresh ? cached.data : await this.refresh(user.id, requestId, cached))
    };
    const stale: Partial<Record<Section, string>> = {};
    const restore = <K extends Section>(key: K) => {
      const at = cached?.observed[key];
      if (
        cached &&
        at &&
        data[key] === null &&
        cached.data[key] !== null &&
        Date.now() - at < this.retentionMs
      ) {
        data[key] = cached.data[key];
        stale[key] = new Date(at).toISOString();
      }
    };
    sections.forEach(restore);
    return { user, ...data, stale };
  }
}
