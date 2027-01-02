import type { Snapshot } from "../entities/dashboard.entity";
export const sections = ["jobs", "applications", "interviews"] as const;
export type Section = (typeof sections)[number];
export interface Stored {
  data: Snapshot;
  observed: Partial<Record<Section, number>>;
  fresh: boolean;
  revision: number;
}
export interface ReadModel {
  find(id: string): Promise<Stored | null>;
  save(id: string, data: Snapshot, started: Date, revision: number): Promise<boolean>;
}
