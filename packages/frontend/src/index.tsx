import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/message-port";
import { render } from "@solidjs/web";

export function start(port: MessagePort) {
  const link = new RPCLink({ port });
  const client = createORPCClient(link);
  render(() => <p>Hello</p>, document.body);
}
