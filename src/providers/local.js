// These adapters only ever return text. No model output reaches the demo driver.
const adapters = {
  ollama: {
    url: "http://127.0.0.1:11434/api/chat",
    extract: (data) => data.message?.content,
  },
  compatible: {
    url: "http://127.0.0.1:1234/v1/chat/completions",
    extract: (data) => data.choices?.[0]?.message?.content,
  },
};
async function askLocal({ id, model }, text, signal) {
  const adapter = Object.hasOwn(adapters, id) && adapters[id];
  if (!adapter || !model?.trim())
    throw new Error("Choose a model in the model menu.");
  const response = await fetch(adapter.url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "omit",
    redirect: "error",
    signal,
    body: JSON.stringify({
      model,
      stream: false,
      messages: [{ role: "user", content: text }],
    }),
  });
  if (!response.ok)
    throw new Error(
      "Model server returned HTTP " + response.status + ". Check the model ID.",
    );
  const answer = adapter.extract(await response.json());
  if (typeof answer !== "string" || !answer.trim())
    throw new Error("No text returned. Check the selected protocol.");
  return answer;
}
if (typeof module !== "undefined") module.exports = { askLocal, adapters };
