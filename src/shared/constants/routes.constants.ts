export enum API_ROUTES {
  ROOT = "/",
  HEALTH = "/health",
  READY = "/ready",
  DASHBOARD = "/api/v1/candidate/dashboard",
  IDENTITY = "/api/v1/candidate/me",
  RECRUITMENT = "/api/v1/me/recruitment",
  INTERVIEWS = "/api/v1/me/interview-schedules",
  LIVE = DASHBOARD + "/live"
}
