// Edit these defaults and reload. Keep tokens and private information out of this file.
const settings = {
  name: "Aura",
  greeting: "What can I help with?",
  accent: "#6653ec",
  mode: "Suggest",
  animations: true,
  timeoutMs: 60000,
  profiles: [
    { id: "ollama", label: "Ollama", model: "llama3.2" },
    { id: "compatible", label: "OpenAI-compatible", model: "" },
  ],
  sample: {
    invoice: "INV-1042 · Northwind Studio · 18 Dec 2026 · $480.00 due",
    calendar:
      "09:30  Team sync\n11:00  Project review\n14:00  Focus time\n16:00  Inbox and follow-ups",
    files: ["splash.png", "invoice.pdf", "archive.zip"],
  },
};
