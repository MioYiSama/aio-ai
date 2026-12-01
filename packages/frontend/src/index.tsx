import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/message-port";
import { render } from "@solidjs/web";

const { port1: clientPort, port2: serverPort } = new MessageChannel();
window.postMessage("start-orpc-client", "*", [serverPort]);
const link = new RPCLink({ port: clientPort });
clientPort.start();
const client = createORPCClient(link);

render(() => <p>Hello</p>, document.body);
