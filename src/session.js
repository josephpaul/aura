// A turn owns the only pending approval. Replacement and stop revoke it.
class Session {
  constructor(sample, mode) {
    this.sample = sample;
    this.files = [...sample.files];
    this.setMode(mode);
  }
  stop() {
    this.controller?.abort();
    this.controller = null;
    this.pending = null;
  }
  begin() {
    this.stop();
    this.controller = new AbortController();
    return this.controller.signal;
  }
  setMode(mode) {
    this.stop();
    this.mode = ["Observe", "Suggest", "Assist"].includes(mode)
      ? mode
      : "Observe";
  }
  demo(prompt) {
    this.begin();
    if (/invoice|bill/i.test(prompt))
      return ["Latest sample invoice", this.sample.invoice];
    if (/calendar|plan|day/i.test(prompt))
      return ["Sample calendar", this.sample.calendar];
    if (!/organize|desktop|files/i.test(prompt))
      return [
        "Offline demo",
        "Try “latest invoice”, “plan my day” or “organize files”. Select a local model for other questions.",
      ];
    const current = this.files.join("\n");
    if (this.mode === "Observe") return ["Sample desktop", current];
    const next = this.files.map((name) => {
      if (name.includes("/")) return name;
      const folder = /\.png$/i.test(name)
        ? "Screenshots"
        : /\.pdf$/i.test(name)
          ? "Documents"
          : "Other";
      return folder + "/" + name;
    });
    if (current === next.join("\n")) return ["Already organized", current];
    if (this.mode === "Assist")
      this.pending = { next, current, expires: Date.now() + 30000 };
    return [
      "Proposed sample folders",
      next.join("\n") +
        (this.pending ? "" : "\n\nSwitch to Assist to try these changes."),
    ];
  }
  approve(proposal) {
    if (!proposal || proposal !== this.pending) return false;
    this.pending = null;
    if (
      this.mode !== "Assist" ||
      Date.now() >= proposal.expires ||
      this.files.join("\n") !== proposal.current
    )
      return false;
    this.files = proposal.next;
    return true;
  }
}
if (typeof module !== "undefined") module.exports = Session;
