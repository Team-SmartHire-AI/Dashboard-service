import { DashboardMessage } from "../../shared/messages/dashboard.messages";
import type { Sources } from "../interfaces/dashboard.interface";
import type { ReadModel, Section } from "../../domain/repositories/dashboard.repository";
import type { DashboardChange } from "../dtos/dashboard-change.dto";
interface Projection extends ReadModel {
  markChanged(id: string | undefined, stream: Section, version: number): Promise<boolean>;
}
export class ProjectChange {
  constructor(
    private readonly model: Projection,
    private readonly sources: Sources,
    private readonly updates: { notify(id?: string): void }
  ) {}
  async apply({ id, stream, version, eventId }: DashboardChange) {
    // The durable invalidation is the recovery path if prefetch fails or races a GET.
    if (!(await this.model.markChanged(id, stream, version))) return;
    try {
      if (!id || stream === "jobs") return;
      const cached = await this.model.find(id);
      if (!cached || !Object.keys(cached.observed).length) return;
      const started = new Date();
      const patch = await this.sources.load(id, eventId, stream);
      if (patch[stream] !== null) await this.model.save(id, patch, started, cached.revision);
    } catch {
      console.warn(DashboardMessage.PREFETCH_FAILED, eventId);
    } finally {
      this.updates.notify(id);
    }
  }
}
