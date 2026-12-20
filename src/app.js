const session = new Session(settings.sample, settings.mode);
const prefs = { animations: settings.animations };
let live = false,
  profile = null;
document.title = settings.name + " · Personal assistant";
document.querySelector(".brand").lastChild.textContent = settings.name;
document.querySelector(".mini strong").textContent = settings.name;
document.documentElement.style.setProperty("--accent", settings.accent);
$("heading").textContent = settings.greeting;
$("prompt").placeholder = "Ask " + settings.name + "…";

function render() {
  $("app").classList.toggle("live", live);
  $("modelName").textContent = profile?.label ?? "Offline demo";
  $("modeText").textContent = profile ? "Text only" : session.mode;
  $("mode").disabled = !!profile;
  $("share").hidden = !!profile;
  $("status").textContent = live
    ? "Waiting for " + profile.label
    : profile
      ? profile.model
      : "Ready when you are";
  $("miniStatus").textContent = live ? "Thinking…" : "Ready";
  $("miniStart").textContent = live ? "Stop" : "Open";
  $("privacy").textContent = profile
    ? "Typed prompts only · " + new URL(adapters[profile.id].url).host
    : "Screen and microphone off";
  document.querySelector(".badge").textContent = profile
    ? "Local endpoint"
    : "Offline demo";
  $("subtitle").textContent = profile
    ? "Only your next message goes to the model."
    : "Try a sample task or connect a local model.";
  const typing = !!$("prompt").value.trim();
  $("start").innerHTML = live
    ? icon("stop") + "Stop"
    : typing || profile
      ? icon("send") + "Send"
      : icon("layers") + "Try demo";
  $("start").classList.toggle("stop", live);
  $("start").disabled = !!profile && !typing && !live;
}
function stop() {
  session.stop();
  live = false;
  closePanel();
  resetResponse();
  render();
}
function selectProfile(value) {
  profile = value;
  $("prompt").value = "";
  stop();
  const labels = profile
    ? ["Explain recursion", "Draft a checklist", "Plan my day"]
    : ["Latest invoice", "Organize files", "Plan my day"];
  ["explain", "organize", "plan"].forEach(
    (id, i) => ($(id).lastChild.textContent = labels[i]),
  );
}
$("provider").onclick = () => {
  stop();
  const panel = openPanel("Choose a model");
  option(
    panel,
    "Offline demo",
    "Sample tasks · no network",
    "layers",
    !profile,
    () => selectProfile(null),
  );
  for (const entry of settings.profiles) {
    const adapter = adapters[entry.id];
    if (!adapter) continue;
    option(
      panel,
      entry.label,
      adapter.url,
      "cpu",
      profile?.id === entry.id,
      () => {
        panel.replaceChildren();
        addText(
          panel,
          "Enter the model ID served at " +
            adapter.url +
            ". Only typed requests and selected prompts are sent. Check how your server handles them.",
        );
        const input = document.createElement("input");
        input.placeholder = "Model ID";
        input.setAttribute("aria-label", "Model ID");
        input.value = profile?.id === entry.id ? profile.model : entry.model;
        panel.append(input);
        const use = addButton(panel, "Use model", "primary wide", () => {
          if (!input.value.trim()) return input.focus();
          selectProfile({ ...entry, model: input.value.trim() });
        });
        input.onkeydown = (e) => {
          if (e.key === "Enter") use.click();
        };
        input.focus();
      },
    );
  }
  if (location.protocol === "file:")
    addText(
      panel,
      "If your server blocks local files, run npm start and open the printed address.",
    );
};
$("mode").onclick = () => {
  stop();
  const panel = openPanel("Demo permissions");
  for (const [mode, description] of [
    ["Observe", "List sample files only."],
    ["Suggest", "Preview folder changes."],
    ["Assist", "Apply reviewed changes to sample data."],
  ]) {
    option(panel, mode, description, "cursor", mode === session.mode, () => {
      session.setMode(mode);
      closePanel();
      render();
    });
  }
};
$("share").onclick = () => {
  const panel = openPanel("Sample data");
  for (const item of [
    settings.sample.invoice,
    settings.sample.calendar,
    ...session.files,
  ])
    addText(panel, item);
};
$("settings").onclick = () => {
  const panel = openPanel("Settings");
  addText(
    panel,
    "Changes last until you reload. Edit src/config.js to change the defaults.",
  );
  option(
    panel,
    "Orb animation",
    "Respects your device’s reduced motion setting.",
    "layers",
    prefs.animations,
    () => {
      prefs.animations = !prefs.animations;
      closePanel();
    },
  );
  addButton(panel, "Reset session and sample files", "primary wide", () => {
    session.files = [...settings.sample.files];
    session.setMode(settings.mode);
    selectProfile(null);
  });
};
function runDemo(text) {
  showResponse(...session.demo(text));
  const proposal = session.pending;
  if (!proposal) return;
  addButton($("response"), "Review changes", "primary wide", () => {
    const panel = openPanel("Move sample files?");
    addText(
      panel,
      "Only the in-memory demo changes. Approval expires after 30 seconds.",
    );
    proposal.next.forEach((path) => addText(panel, path));
    addButton(panel, "Approve sample changes", "primary wide", () => {
      closePanel();
      if (session.approve(proposal))
        showResponse("Sample files organized", session.files.join("\n"));
      else
        showResponse(
          "No changes made",
          "Run the request again for a fresh preview.",
        );
    });
    addButton(panel, "Cancel", "tool wide", stop);
    $("modal").onclose = () => {
      $("modal").onclose = null;
      if (session.pending === proposal) {
        session.stop();
        resetResponse();
      }
    };
  });
}
async function run(text) {
  if (live) return;
  $("prompt").value = "";
  if (!profile) {
    render();
    return runDemo(text);
  }
  const signal = session.begin();
  live = true;
  resetResponse();
  render();
  const timeout = setTimeout(() => {
    if (!signal.aborted) {
      stop();
      showResponse("Request timed out", "Check your local model server.");
    }
  }, settings.timeoutMs);
  try {
    const answer = await askLocal(profile, text, signal);
    if (!signal.aborted) showResponse(profile.model, answer);
  } catch (error) {
    if (!signal.aborted)
      showResponse(
        "Couldn’t get a reply",
        error instanceof TypeError
          ? "Check the server and its allowed origins. Run npm start and open http://127.0.0.1:4173."
          : error.message,
      );
  } finally {
    clearTimeout(timeout);
    if (!signal.aborted) {
      live = false;
      render();
    }
  }
}
for (const id of ["explain", "organize", "plan"])
  $(id).onclick = () => run($(id).textContent.trim());
$("start").onclick = () =>
  live ? stop() : run($("prompt").value.trim() || "Latest invoice");
$("prompt").oninput = render;
$("prompt").onkeydown = (e) => {
  if (!live && !e.isComposing && e.key === "Enter" && $("prompt").value.trim())
    $("start").click();
};
$("compact").onclick = () => $("app").classList.add("compact");
$("expand").onclick = () => $("app").classList.remove("compact");
$("miniStart").onclick = () => (live ? stop() : $("expand").click());
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault();
    stop();
    $("expand").click();
  }
  if (
    (e.metaKey || e.ctrlKey) &&
    e.shiftKey &&
    e.code === "Space" &&
    !$("modal").open
  ) {
    e.preventDefault();
    $("app").classList.toggle("compact");
  }
});
render();
