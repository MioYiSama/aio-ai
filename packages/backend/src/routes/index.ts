import { os } from "@orpc/server";

export default {
  conversations: os.lazy(() => import("./conversations")),
  projects: os.lazy(() => import("./projects")),
};
