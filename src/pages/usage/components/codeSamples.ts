/** API 接入代码示例生成（原 UsagePage.tsx 的 scripts 模板抽出为纯函数）。 */

export type Platform = "curl-mac" | "curl-windows" | "javascript" | "typescript" | "java";
export type Protocol = "chat" | "responses" | "anthropic";

export function buildScripts(
  endpoints: Record<Protocol, string>,
  keyForSamples: string,
  selModel: string,
): Record<Protocol, Record<Platform, string>> {
  return {
    chat: {
      "curl-mac": `curl ${endpoints.chat} \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer ${keyForSamples}" \\
  -d '{
    "model": "${selModel}",
    "messages": [{"role": "user", "content": "Hello!"}]
  }'`,
      "curl-windows": `curl ${endpoints.chat} ^
  -H "Content-Type: application/json" ^
  -H "Authorization: Bearer ${keyForSamples}" ^
  -d "{\\"model\\": \\"${selModel}\\", \\"messages\\": [{\\"role\\": \\"user\\", \\"content\\": \\"Hello!\\"}]}"`,
      javascript: `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "${endpoints.chat.replace("/chat/completions", "")}",
  apiKey: "${keyForSamples}",
});

const response = await client.chat.completions.create({
  model: "${selModel}",
  messages: [{ role: "user", content: "Hello!" }],
});
console.log(response.choices[0].message.content);`,
      typescript: `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "${endpoints.chat.replace("/chat/completions", "")}",
  apiKey: "${keyForSamples}",
});

async function main() {
  const response = await client.chat.completions.create({
    model: "${selModel}",
    messages: [{ role: "user" as const, content: "Hello!" }],
  });
  console.log(response.choices[0].message.content);
}
main();`,
      java: `import java.net.URI;
import java.net.http.*;

public class XapiTest {
  public static void main(String[] args) throws Exception {
    HttpClient client = HttpClient.newHttpClient();
    String body = "{\\"model\\": \\"${selModel}\\", \\"messages\\": [{\\"role\\": \\"user\\", \\"content\\": \\"Hello!\\"}]}";
    HttpRequest req = HttpRequest.newBuilder()
      .uri(URI.create("${endpoints.chat}"))
      .header("Content-Type", "application/json")
      .header("Authorization", "Bearer ${keyForSamples}")
      .POST(HttpRequest.BodyPublishers.ofString(body))
      .build();
    HttpResponse<String> resp = client.send(req, HttpResponse.BodyHandlers.ofString());
    System.out.println(resp.body());
  }
}`,
    },
    responses: {
      "curl-mac": `curl ${endpoints.responses} \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer ${keyForSamples}" \\
  -d '{
    "model": "${selModel}",
    "input": [{"type": "message", "role": "user", "content": [{"type": "input_text", "text": "Hello!"}]}]
  }'`,
      "curl-windows": `curl ${endpoints.responses} ^
  -H "Content-Type: application/json" ^
  -H "Authorization: Bearer ${keyForSamples}" ^
  -d "{\\"model\\": \\"${selModel}\\", \\"input\\": [{\\"type\\": \\"message\\", \\"role\\": \\"user\\", \\"content\\": [{\\"type\\": \\"input_text\\", \\"text\\": \\"Hello!\\"}]}]}"`,
      javascript: `// OpenAI Responses API (fetch)
const response = await fetch("${endpoints.responses}", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "Authorization": "Bearer ${keyForSamples}",
  },
  body: JSON.stringify({
    model: "${selModel}",
    input: [{ type: "message", role: "user", content: [{ type: "input_text", text: "Hello!" }] }],
  }),
});
const data = await response.json();
console.log(data.output[0].content[0].text);`,
      typescript: `// OpenAI Responses API (fetch)
async function main() {
  const response = await fetch("${endpoints.responses}", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": "Bearer ${keyForSamples}",
    },
    body: JSON.stringify({
      model: "${selModel}",
      input: [{ type: "message" as const, role: "user" as const, content: [{ type: "input_text" as const, text: "Hello!" }] }],
    }),
  });
  const data = await response.json();
  console.log(data.output[0].content[0].text);
}
main();`,
      java: `import java.net.URI;
import java.net.http.*;

public class ResponsesTest {
  public static void main(String[] args) throws Exception {
    HttpClient client = HttpClient.newHttpClient();
    String body = "{\\"model\\": \\"${selModel}\\", \\"input\\": [{\\"type\\": \\"message\\", \\"role\\": \\"user\\", \\"content\\": [{\\"type\\": \\"input_text\\", \\"text\\": \\"Hello!\\"}]}]}";
    HttpRequest req = HttpRequest.newBuilder()
      .uri(URI.create("${endpoints.responses}"))
      .header("Content-Type", "application/json")
      .header("Authorization", "Bearer ${keyForSamples}")
      .POST(HttpRequest.BodyPublishers.ofString(body))
      .build();
    HttpResponse<String> resp = client.send(req, HttpResponse.BodyHandlers.ofString());
    System.out.println(resp.body());
  }
}`,
    },
    anthropic: {
      "curl-mac": `curl ${endpoints.anthropic} \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: ${keyForSamples}" \\
  -H "anthropic-version: 2023-06-01" \\
  -d '{
    "model": "${selModel}",
    "max_tokens": 1024,
    "messages": [{"role": "user", "content": "Hello!"}]
  }'`,
      "curl-windows": `curl ${endpoints.anthropic} ^
  -H "Content-Type: application/json" ^
  -H "x-api-key: ${keyForSamples}" ^
  -H "anthropic-version: 2023-06-01" ^
  -d "{\\"model\\": \\"${selModel}\\", \\"max_tokens\\": 1024, \\"messages\\": [{\\"role\\": \\"user\\", \\"content\\": \\"Hello!\\"}]}"`,
      javascript: `// Anthropic Messages API (fetch)
const response = await fetch("${endpoints.anthropic}", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "x-api-key": "${keyForSamples}",
    "anthropic-version": "2023-06-01",
  },
  body: JSON.stringify({
    model: "${selModel}",
    max_tokens: 1024,
    messages: [{ role: "user", content: "Hello!" }],
  }),
});
const data = await response.json();
console.log(data.content[0].text);`,
      typescript: `// Anthropic Messages API (fetch)
async function main() {
  const response = await fetch("${endpoints.anthropic}", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": "${keyForSamples}",
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "${selModel}",
      max_tokens: 1024,
      messages: [{ role: "user" as const, content: "Hello!" }],
    }),
  });
  const data = await response.json();
  console.log(data.content[0].text);
}
main();`,
      java: `import java.net.URI;
import java.net.http.*;

public class AnthropicTest {
  public static void main(String[] args) throws Exception {
    HttpClient client = HttpClient.newHttpClient();
    String body = "{\\"model\\": \\"${selModel}\\", \\"max_tokens\\": 1024, \\"messages\\": [{\\"role\\": \\"user\\", \\"content\\": \\"Hello!\\"}]}";
    HttpRequest req = HttpRequest.newBuilder()
      .uri(URI.create("${endpoints.anthropic}"))
      .header("Content-Type", "application/json")
      .header("x-api-key", "${keyForSamples}")
      .header("anthropic-version", "2023-06-01")
      .POST(HttpRequest.BodyPublishers.ofString(body))
      .build();
    HttpResponse<String> resp = client.send(req, HttpResponse.BodyHandlers.ofString());
    System.out.println(resp.body());
  }
}`,
    },
  };
}
