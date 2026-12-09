import { loadEnv } from "vite";

Object.assign(process.env, {
  ...loadEnv(process.env.NODE_ENV ?? "development", process.cwd(), ""),
  ...process.env,
});
