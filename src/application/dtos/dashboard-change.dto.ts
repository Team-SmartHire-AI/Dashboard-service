import type { Section } from "../../domain/repositories/dashboard.repository";
export interface DashboardChange {
  id?: string;
  stream: Section;
  version: number;
  eventId: string;
}
