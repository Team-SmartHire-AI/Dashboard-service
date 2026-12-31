import { DashboardMessage } from "./shared/messages/dashboard.messages";
import { configuration } from "./infrastructure/config/env";
import { createContainer } from "./composition/container";
import { createApp } from "./app";

async function start() {
  const config = configuration();
  const container = await createContainer(config);
  const server = createApp(container.dashboard, container.ready, container.brokerReady).listen(
    config.PORT,
    config.HOST,
    () => console.info(DashboardMessage.LISTENING, config.PORT)
  );
  container.live.attach(server, config.FRONTEND_ORIGIN, container.dashboard);
  const shutdown = () => {
    container.live.close();
    server.close(() => void container.close());
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}
start().catch((error) => {
  console.error(DashboardMessage.START_FAILED, error.name, error.code);
  process.exit(1);
});
