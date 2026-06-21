import { loadConfigFromProcess } from "../config/env.js";
import { startServer } from "./app.js";

const config = loadConfigFromProcess();
const server = await startServer(config);

const close = async (signal: NodeJS.Signals): Promise<void> => {
  server.log.info({ signal }, "shutting down");
  await server.close();
};

process.once("SIGINT", () => {
  void close("SIGINT");
});

process.once("SIGTERM", () => {
  void close("SIGTERM");
});
