const { randomUUID } = require("node:crypto");
const { toolsFor } = require("./protocol.cjs");
const denied = { status: "denied" };
class Broker {
  constructor(profile, driver, review, signal, launch) {
    this.launch = launch;
    this.allowed = new Set(toolsFor(profile).map((t) => t.name));
    this.driver = driver;
    this.review = review;
    this.signal = signal;
    this.ids = new Set();
    this.busy = false;
    this.reset();
  }
  reset() {
    this.remaining = 12;
    this.observation = null;
  }
  async act({ id, name, args }) {
    if (
      this.signal.aborted ||
      this.busy ||
      --this.remaining < 0 ||
      typeof id !== "string" ||
      !id ||
      id.length > 200 ||
      this.ids.has(id) ||
      this.ids.size >= 500
    )
      return denied;
    this.ids.add(id);
    if (
      !this.allowed.has(name) ||
      !args ||
      typeof args !== "object" ||
      Array.isArray(args)
    )
      return denied;
    this.busy = true;
    try {
      if (name === "open_app") {
        if (
          !this.launch ||
          Object.keys(args).join() !== "name" ||
          typeof args.name !== "string"
        )
          return denied;
        return await this.launch(args.name, this.signal);
      }
      if (name === "inspect") {
        if (Object.keys(args).length) return denied;
        const snapshot = await this.driver.inspect();
        if (this.signal.aborted) return denied;
        this.observation = { id: randomUUID(), snapshot, time: Date.now() };
        return {
          status: "ok",
          observation: this.observation.id,
          text: snapshot.text,
          links: snapshot.links.map(({ label }, i) => ({
            element: String(i),
            label,
          })),
        };
      }
      const obs = this.observation;
      if (
        !obs ||
        obs.id !== args.observation ||
        Object.keys(args).sort().join() !== "element,observation" ||
        typeof args.element !== "string" ||
        !/^([0-9]|[12][0-9])$/.test(args.element)
      )
        return denied;
      const index = Number(args.element),
        link = obs.snapshot.links[index];
      if (!link) return denied;
      const fresh = async () =>
        JSON.stringify(await this.driver.inspect()) ===
          JSON.stringify(obs.snapshot) &&
        !this.signal.aborted &&
        this.observation === obs &&
        Date.now() - obs.time < 45000;
      if (!(await fresh())) return denied;
      if (name === "highlight") {
        await this.driver.highlight(index);
        return { status: "ok" };
      }
      if (
        !this.driver.permits(link.url) ||
        !(await this.review(link, this.signal)) ||
        !(await fresh())
      )
        return denied;
      this.observation = null;
      if (this.signal.aborted) return denied;
      try {
        const after = await this.driver.navigate(link.url);
        if (
          after.url !== link.url ||
          !after.heading ||
          after.url === obs.snapshot.url
        )
          return { status: "unknown" };
        return { status: "ok", heading: after.heading };
      } catch {
        return { status: "unknown" };
      }
    } catch {
      return denied;
    } finally {
      this.busy = false;
    }
  }
}
module.exports = Broker;
