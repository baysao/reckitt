// Local stand-in for the Got It partner API. Programmable latency and failure
// responses arrive in phase 5; today the fake answers health checks only.
// The two fakes share no code on purpose, so each one stays standalone.
import { createServer } from "node:http";

const port = Number(process.env.PORT ?? 9003);

createServer((request, response) => {
  if (request.method === "GET" && request.url === "/health") {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ status: "ok" }));
    return;
  }
  response.writeHead(404, { "content-type": "application/json" });
  response.end(JSON.stringify({ error: "not_found" }));
}).listen(port, "0.0.0.0");
