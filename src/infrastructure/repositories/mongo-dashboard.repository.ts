import { DashboardMessage } from "../../shared/messages/dashboard.messages";
import type { Db, Document } from "mongodb";
import type { ReadModel, Section } from "../../domain/repositories/dashboard.repository";
import { sections } from "../../domain/repositories/dashboard.repository";
import { snapshot, type Snapshot } from "../../domain/entities/dashboard.entity";

type Projection = {
  _id: string;
  data?: Snapshot;
  observed?: Partial<Record<Section, number>>;
  revision?: number;
  freshUntil?: Date;
  expiresAt: Date;
  updatedAt?: Date;
};
export class MongoReadModel implements ReadModel {
  private readonly collection;
  constructor(
    db: Db,
    private readonly ttl: number,
    private readonly retention: number
  ) {
    this.collection = db.collection<Projection>("candidate_dashboards");
  }
  async initialize() {
    await this.collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  }
  async find(id: string) {
    try {
      const row = await this.collection.findOne({ _id: id });
      if (!row) return null;
      const data = snapshot.parse({
        jobs: null,
        applications: null,
        interviews: null,
        ...row.data
      });
      if (data.applications?.some((item) => item.candidate_id !== id)) return null;
      const observed = row.observed ?? {};
      for (const k of sections)
        if (!observed[k] || Date.now() - observed[k]! >= this.retention * 1000) data[k] = null;
      return {
        data,
        observed,
        revision: row.revision ?? 0,
        fresh:
          !!row.freshUntil &&
          row.freshUntil.getTime() > Date.now() &&
          sections.every((k) => data[k] !== null)
      };
    } catch {
      console.warn(DashboardMessage.READ_FAILED);
      return null;
    }
  }
  async save(id: string, data: Snapshot, started: Date, revision: number) {
    const complete = sections.every((k) => data[k] !== null);
    const set: Document = {
      updatedAt: started,
      expiresAt: new Date(+started + this.retention * 1000),
      freshUntil: complete ? new Date(+started + this.ttl * 1000) : started
    };
    for (const key of sections)
      if (data[key] !== null) {
        set["data." + key] = data[key];
        set["observed." + key] = +started;
      }
    try {
      const saved = await this.collection.updateOne(
        {
          _id: id,
          ...(revision
            ? { revision }
            : { $or: [{ revision: 0 }, { revision: { $exists: false } }] })
        },
        { $set: set, $inc: { revision: 1 } },
        { upsert: !revision }
      );
      return !!(saved.modifiedCount || saved.upsertedCount);
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) console.warn(DashboardMessage.SAVE_FAILED);
      return false;
    }
  }
  async markChanged(id: string | undefined, stream: string, version: number) {
    const field = "versions." + stream;
    const changed = { $or: [{ [field]: { $lt: version } }, { [field]: { $exists: false } }] };
    const update = {
      $set: { freshUntil: new Date(0), [field]: version },
      $inc: { revision: 1 },
      $setOnInsert: { expiresAt: new Date(Date.now() + this.retention * 1000) }
    };
    if (!id) {
      return (await this.collection.updateMany(changed, update)).modifiedCount > 0;
    }
    try {
      const result = await this.collection.updateOne({ _id: id, ...changed }, update, {
        upsert: true
      });
      return !!(result.modifiedCount || result.upsertedCount);
    } catch (err) {
      if ((err as { code?: number }).code === 11000) return false;
      throw err;
    }
  }
}
