import { start } from "@aio-ai/frontend";

const { port1: clientPort, port2: serverPort } = new MessageChannel();
window.postMessage("start-orpc-client", "*", [serverPort]);
clientPort.start();
start(clientPort);
