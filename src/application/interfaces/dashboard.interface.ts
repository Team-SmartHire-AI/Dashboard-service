import type { Snapshot, User } from "../../domain/entities/dashboard.entity";
export interface Accounts {
  current(authorization: string, requestId: string): Promise<User>;
}
export interface Sources {
  load(id: string, requestId: string, stream?: "applications" | "interviews"): Promise<Snapshot>;
}
