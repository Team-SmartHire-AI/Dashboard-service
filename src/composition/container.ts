import { DashboardMessage } from "../shared/messages/dashboard.messages";
import { ProjectChange } from "../application/use-cases/project-change.use-case";
import { MongoClient } from "mongodb";
import { CandidateDashboard } from "../application/use-cases/candidate-dashboard.use-case";
import { ActivityReader, IdentityReader } from "../infrastructure/clients/dashboard.client";
import { MongoReadModel } from "../infrastructure/repositories/mongo-dashboard.repository";
import { subscribe } from "../infrastructure/messaging/dashboard.consumer";
import { LiveDashboard } from "../presentation/websockets/dashboard.socket";
import type { Config } from "../infrastructure/config/env";

export async function createContainer(config: Config) {
  const services = new ActivityReader(config);
  const client = new MongoClient(config.MONGODB_URI, {
    serverSelectionTimeoutMS: 600,
    socketTimeoutMS: 1000
  });
  const db = client.db();
  const model = new MongoReadModel(
    db,
    config.READ_MODEL_TTL_SECONDS,
    config.STALE_RETENTION_SECONDS
  );
  const initialize = () =>
    model.initialize().catch(() => console.warn(DashboardMessage.MODEL_UNAVAILABLE));
  await initialize();
  const retry = setInterval(initialize, 300000);
  retry.unref();
  const dashboard = new CandidateDashboard(
    new IdentityReader(config),
    services,
    model,
    config.STALE_RETENTION_SECONDS * 1000
  );
  const live = new LiveDashboard();
  const projector = new ProjectChange(model, services, live);
  const events = subscribe(config.RABBITMQ_URL, (event) => projector.apply(event));
  return {
    dashboard,
    live,
    brokerReady: events.ready,
    ready: async () => ({
      broker: events.ready(),
      database: await db.command({ ping: 1 }).then(
        () => true,
        () => false
      )
    }),
    close: async () => {
      clearInterval(retry);
      await events.close();
      await client.close();
    }
  };
}
