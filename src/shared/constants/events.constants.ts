export enum DashboardEvent {
  CONNECTED = "dashboard.connected",
  UPDATED = "dashboard.updated",
  QUEUE = "dashboard.candidate.changes",
  RECRUITMENT = "smarthire.recruitment",
  INTERVIEW = "smarthire.interview",
  APPLICATION_PREFIX = "recruitment.application.",
  JOB_PREFIX = "recruitment.job.",
  INTERVIEW_PREFIX = "interview.",
  FAILED = "projection_failed",
  INVALID = "invalid"
}
