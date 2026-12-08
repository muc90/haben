import { createStart } from "@tanstack/react-start";
import { teilMiddleware } from "./server/teil.ts";

export const startInstance = createStart(() => ({
  requestMiddleware: [teilMiddleware],
}));
