export enum DashboardMessage {
  PREFETCH_FAILED = "Dashboard prefetch failed; next authenticated read will retry",
  READ_FAILED = "Dashboard read unavailable, using live services",
  SAVE_FAILED = "Dashboard projection update failed",
  UNAUTHORIZED = "Authentication required",
  FORBIDDEN = "Active candidate required",
  UNEXPECTED_EVENT = "Unexpected event",
  MISSING_OWNER = "Missing owner",
  SUBSCRIPTION_FAILED = "Dashboard subscription failed",
  MODEL_UNAVAILABLE = "Read model unavailable; live reads enabled",
  SUCCESS = "Candidate dashboard",
  UNAVAILABLE = "Dashboard unavailable",
  LISTENING = "Dashboard listening on",
  START_FAILED = "Dashboard startup failed",
  IDENTITY_UNAVAILABLE = "Identity unavailable",
  INVALID_OWNER = "Invalid owner",
  ACCESS_DENIED = "Upstream authorization failed"
}
