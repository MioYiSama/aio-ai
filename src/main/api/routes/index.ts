import { os } from "@orpc/server";

export default {
  app: os.lazy(() => import("./app")),
  chat: os.lazy(() => import("./chat")),
  conversations: os.lazy(() => import("./conversations")),
  messages: os.lazy(() => import("./messages")),
  models: os.lazy(() => import("./models")),
  projects: os.lazy(() => import("./projects")),
  providers: os.lazy(() => import("./providers")),
  settings: os.lazy(() => import("./settings")),
};
