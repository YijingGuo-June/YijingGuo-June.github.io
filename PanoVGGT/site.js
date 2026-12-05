import { PointView, readCloud } from "./point-view.js?v=room2";

const byId = id => document.getElementById(id);
const ui = Object.fromEntries([
  "case-nav", "scene-title", "scene-meta", "source-image", "layer-caption", "depth-legend",
  "viewer-status", "viewer-hint", "cloud-poster", "cloud-stats", "frames", "frame-label",
  "previous-frame", "next-frame", "scene-credit", "download-cloud", "credits-list",
  "cloud", "viewport", "room", "orbit", "cameras", "sky", "reset", "fullscreen",
].map(id => [id, byId(id)]));
const layerButtons = [...document.querySelectorAll(".mode")];
const num = new Intl.NumberFormat("en");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let view, current, index = 0, mode = "rgb", cloudLoad, skyLoad;
let groundReady = false, skyReady = false;
let cameraVisible = true;
let roomFrame = 0;

const asset = (scene, name) => `assets/scenes/${scene.id}/${name}`;
const setPressed = (button, value) => button.setAttribute("aria-pressed", String(value));
const isPressed = button => button.getAttribute("aria-pressed") === "true";

function sourceLink(text, href) {
  const link = document.createElement("a");
  link.href = href;
  link.textContent = text;
  return link;
}

function creditParts(source) {
  return [
    sourceLink(source.name, source.url), ` by ${source.authors} · `,
    sourceLink(source.license, source.licenseUrl),
  ];
}

function setViewerStatus(message) {
  ui["viewer-status"].hidden = !message;
  ui["viewer-status"].textContent = message;
}

function showPointCount() {
  const { points, skyPoints } = current;
  const extra = isPressed(ui.sky) && skyReady ? skyPoints : 0;
  ui["cloud-stats"].textContent = `${num.format(points + extra)} points`;
}

function stopRoomTurn() {
  cancelAnimationFrame(roomFrame);
  roomFrame = 0;
  ui.room.textContent = "Inside 360°";
}

function setRoomControls(inside) {
  ui.cameras.disabled = inside;
  setPressed(ui.cameras, !inside && cameraVisible);
  view.showCameras(!inside && cameraVisible);
  ui["viewer-hint"].textContent = inside
    ? "Drag to look around · Reset view to exit"
    : "Drag to rotate · Scroll to zoom";
  ui.cloud.setAttribute("aria-label", inside
    ? "Interior point cloud. Use arrow keys to look around."
    : "Interactive 3D point cloud. Use arrow keys to rotate and plus or minus to zoom.");
}

function startRoomTurn(animate) {
  const room = current.room;
  view.spin(false);
  setPressed(ui.orbit, false);
  view.enterRoom(room);
  setRoomControls(true);
  view.render();
  if (!animate) return;

  let start;
  const advance = time => {
    start ??= time;
    const progress = Math.min((time - start) / (room.seconds * 1000), 1);
    view.turnRoom(room, progress * progress * (3 - 2 * progress));
    if (progress < 1) roomFrame = requestAnimationFrame(advance);
    else stopRoomTurn();
  };
  ui.room.textContent = "Stop turn";
  roomFrame = requestAnimationFrame(advance);
}

function resetView() {
  stopRoomTurn();
  view.reset();
  setRoomControls(false);
}

function updateLayer() {
  if (!current) return;
  const frame = current.frames[index];
  const label = {rgb: "Equirectangular RGB", depth: "Predicted radial depth", mask: "SAM 3.1 sky mask"};
  ui["source-image"].src = asset(current, `${frame.key}-${mode}.webp`);
  ui["source-image"].alt = `${label[mode]} for ${current.title}, frame ${index + 1}`;
  ui["layer-caption"].textContent = mode === "mask"
    ? (frame.skyFraction > 0
      ? `Sky in cyan · ${(100 * frame.skyFraction).toFixed(1)}% of pixels`
      : "SAM 3.1 detected no sky")
    : label[mode];
  ui["depth-legend"].hidden = mode !== "depth";
  ui["frame-label"].textContent = `Frame ${index + 1} of ${current.frames.length}`;
  ui["previous-frame"].disabled = index === 0;
  ui["next-frame"].disabled = index === current.frames.length - 1;
  [...ui.frames.children].forEach((button, i) => setPressed(button, i === index));
  layerButtons.forEach(button => setPressed(button, button.dataset.mode === mode));
  if (groundReady) view.highlight(index);
}

function selectFrame(frameIndex) {
  if (!current || frameIndex < 0 || frameIndex >= current.frames.length) return;
  index = frameIndex;
  updateLayer();
}

async function selectScene(scene, playRoom = false) {
  if (current === scene) return;
  stopRoomTurn();
  cloudLoad?.abort();
  skyLoad?.abort();
  cloudLoad = new AbortController();
  current = scene;
  index = 0;
  groundReady = skyReady = false;

  const cloudPath = asset(scene, scene.cloudFile ?? "cloud.ply");
  const currentTab = caseTabs.get(scene.id)?.button;
  for (const { button } of caseTabs.values()) setPressed(button, button === currentTab);
  revealCase(currentTab);
  ui["scene-title"].textContent = scene.title;
  ui["scene-meta"].textContent = `${scene.frames.length} ${scene.frames.length === 1 ? "panorama" : "panoramas"} · ${scene.category}`;
  ui["scene-credit"].replaceChildren(...creditParts(scene.source));
  ui["download-cloud"].href = cloudPath;
  ui["download-cloud"].download = `panovggt-${scene.id}.ply`;
  ui["download-cloud"].hidden = false;
  ui["cloud-poster"].src = asset(scene, "poster.webp");
  ui["cloud-poster"].hidden = false;
  ui["cloud-stats"].textContent = "";
  ui.cloud.hidden = true;
  ui["viewer-hint"].hidden = true;
  ui.room.hidden = !scene.room;
  for (const name of ["room", "orbit", "cameras", "sky", "reset", "fullscreen"]) ui[name].disabled = true;
  setPressed(ui.orbit, false);
  setPressed(ui.sky, false);
  ui.sky.title = scene.skyPoints ? "Show the sky points filtered from this reconstruction" : "No sky regions in this scene";
  ui.frames.style.setProperty("--num-frames", Math.min(6, scene.frames.length));
  ui.frames.replaceChildren(...scene.frames.map((frame, i) => {
    const btn = document.createElement("button");
    btn.className = "frame";
    btn.type = "button";
    btn.title = `View panorama ${i + 1}`;
    btn.setAttribute("aria-label", btn.title);
    btn.addEventListener("click", () => selectFrame(i));
    const image = new Image();
    image.loading = "lazy";
    image.alt = "";
    image.src = asset(scene, `${frame.key}-thumb.webp`);
    btn.append(image);
    return btn;
  }));
  updateLayer();

  if (!view) {
    try { view = new PointView(ui.cloud); }
    catch {
      setViewerStatus("WebGL is unavailable. A static point-cloud preview is shown.");
      return;
    }
  }
  try {
    setViewerStatus("Loading point cloud…");
    const data = await readCloud(cloudPath, cloudLoad.signal);
    if (current !== scene) return;
    if (data.count !== scene.points) throw new Error("Point count mismatch");
    ui.cloud.hidden = false;
    view.resize();
    view.setCloud(data, scene);
    view.spin(false);
    setRoomControls(false);
    view.highlight(index);
    view.render();
    groundReady = true;
    ui["cloud-poster"].hidden = true;
    ui["viewer-hint"].hidden = false;
    for (const name of ["orbit", "reset"]) ui[name].disabled = false;
    ui.room.disabled = !scene.room;
    ui.fullscreen.disabled = typeof ui.viewport.requestFullscreen !== "function";
    ui.sky.disabled = !scene.skyPoints;
    showPointCount();
    setViewerStatus("");
    if (playRoom && scene.room) startRoomTurn(!reducedMotion.matches);
  } catch (error) {
    if (error.name !== "AbortError" && current === scene) {
      setViewerStatus("Point cloud unavailable. A static preview is shown.");
    }
  }
}

async function toggleSky() {
  if (!groundReady || !current.skyPoints) return;
  const scene = current;
  const on = !isPressed(ui.sky);
  setPressed(ui.sky, on);
  if (on && !skyReady) {
    ui.sky.disabled = true;
    setViewerStatus("Loading sky points…");
    skyLoad = new AbortController();
    try {
      const data = await readCloud(asset(scene, "sky.ply"), skyLoad.signal);
      if (current !== scene) return;
      if (data.count !== scene.skyPoints) throw new Error("Sky point count mismatch");
      view.setSky(data);
      skyReady = true;
      setViewerStatus("");
    } catch (error) {
      if (error.name !== "AbortError" && current === scene) {
        setPressed(ui.sky, false);
        setViewerStatus("Sky points unavailable.");
      }
      return;
    } finally {
      if (current === scene) ui.sky.disabled = false;
    }
  }
  view.showSky(on);
  showPointCount();
}

ui.frames.addEventListener("keydown", event => {
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
  event.preventDefault();
  const last = current.frames.length - 1;
  const target = {
    ArrowLeft: Math.max(0, index - 1), ArrowRight: Math.min(last, index + 1), Home: 0, End: last,
  }[event.key];
  selectFrame(target);
  ui.frames.children[target].focus();
});
ui["previous-frame"].addEventListener("click", () => selectFrame(index - 1));
ui["next-frame"].addEventListener("click", () => selectFrame(index + 1));
layerButtons.forEach(button => button.addEventListener("click", () => {
  mode = button.dataset.mode;
  updateLayer();
}));
ui.room.addEventListener("click", () => {
  if (roomFrame) stopRoomTurn();
  else startRoomTurn(true);
});
ui.orbit.addEventListener("click", () => {
  if (view.roomCamera) resetView();
  const on = !isPressed(ui.orbit);
  setPressed(ui.orbit, on);
  view.spin(on);
});
ui.cameras.addEventListener("click", () => {
  cameraVisible = !cameraVisible;
  setPressed(ui.cameras, cameraVisible);
  view.showCameras(cameraVisible);
});
ui.sky.addEventListener("click", toggleSky);
ui.reset.addEventListener("click", resetView);
ui.fullscreen.addEventListener("click", async () => {
  try { await ui.viewport.requestFullscreen(); }
  catch { setViewerStatus("Fullscreen is unavailable in this browser."); }
});
ui.cloud.addEventListener("keydown", event => {
  if (!groundReady || !["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "+", "=", "-"].includes(event.key)) return;
  event.preventDefault();
  stopRoomTurn();
  view.move(event.key);
});
ui.cloud.addEventListener("pointerdown", () => {
  stopRoomTurn();
  setPressed(ui.orbit, false);
  view.spin(false);
});
ui.cloud.addEventListener("webglcontextlost", event => {
  event.preventDefault();
  stopRoomTurn();
  ui.cloud.hidden = true;
  ui["cloud-poster"].hidden = false;
  setViewerStatus("The 3D context was interrupted. The static reconstruction is shown.");
});
ui.cloud.addEventListener("webglcontextrestored", () => {
  if (groundReady) {
    ui.cloud.hidden = false;
    ui["cloud-poster"].hidden = true;
    setViewerStatus("");
    view.resize();
  }
});

const caseTabs = new Map();
const caseFilter = byId("case-filter");
const caseNav = ui["case-nav"];
const latestCase = byId("latest-case");
const casePrev = byId("case-prev");
const caseNext = byId("case-next");
const compactCases = matchMedia("(max-width: 800px)");
let lastAnnouncement = "";

function updateGalleryArrows() {
  const horizontal = compactCases.matches;
  const offset = horizontal ? caseNav.scrollLeft : caseNav.scrollTop;
  const visible = horizontal ? caseNav.clientWidth : caseNav.clientHeight;
  const total = horizontal ? caseNav.scrollWidth : caseNav.scrollHeight;
  casePrev.disabled = offset <= 2;
  caseNext.disabled = offset + visible >= total - 2;
}

function revealCase(button) {
  if (!button || button.hidden) return;
  const area = caseNav.getBoundingClientRect();
  const tile = button.getBoundingClientRect();
  if (compactCases.matches) {
    if (tile.left < area.left) caseNav.scrollLeft += tile.left - area.left;
    else if (tile.right > area.left + caseNav.clientWidth) {
      caseNav.scrollLeft += tile.right - area.left - caseNav.clientWidth;
    }
  } else if (tile.top < area.top) {
    caseNav.scrollTop += tile.top - area.top;
  } else if (tile.bottom > area.top + caseNav.clientHeight) {
    caseNav.scrollTop += tile.bottom - area.top - caseNav.clientHeight;
  }
}

function matchesFilter(scene) {
  const choice = caseFilter.value;
  if (choice === "new") return Boolean(scene.addedAt);
  if (choice === "multi") return scene.frames.length > 1;
  if (choice === "single") return scene.frames.length === 1;
  return true;
}

function updateCaseFilter() {
  let visible = 0;
  for (const {button, scene} of caseTabs.values()) {
    button.hidden = !matchesFilter(scene);
    if (!button.hidden) visible++;
  }
  const copy = `${num.format(visible)} ${visible === 1 ? "scene" : "scenes"}`;
  if (lastAnnouncement !== copy) {
    byId("case-count").textContent = copy;
    lastAnnouncement = copy;
  }
  requestAnimationFrame(updateGalleryArrows);
}

function addTabs(scenes) {
  for (const scene of scenes) {
    if (caseTabs.has(scene.id)) continue;
    const button = document.createElement("button");
    button.className = "case-tab";
    button.type = "button";
    button.dataset.scene = scene.id;
    setPressed(button, false);
    const image = new Image();
    image.alt = "";
    image.loading = "lazy";
    image.src = asset(scene, "tile.webp");
    const title = document.createElement("span");
    title.textContent = scene.title;
    button.append(image, title);
    button.addEventListener("click", () => {
      const url = new URL(location.href);
      url.searchParams.set("case", scene.id);
      url.searchParams.delete("play");
      history.replaceState(history.state, "", url);
      selectScene(scene);
    });
    caseTabs.set(scene.id, {scene, button});
    caseNav.append(button);
  }
  latestCase.hidden = !scenes.some(scene => scene.addedAt);
  updateCaseFilter();
}

caseFilter.addEventListener("change", () => {
  caseNav.scrollTo(0, 0);
  updateCaseFilter();
  revealCase(caseTabs.get(current?.id)?.button);
});
caseNav.addEventListener("scroll", updateGalleryArrows, {passive: true});
new ResizeObserver(updateGalleryArrows).observe(caseNav);
compactCases.addEventListener("change", () => {
  revealCase(caseTabs.get(current?.id)?.button);
  updateGalleryArrows();
});
for (const [button, direction] of [[casePrev, -1], [caseNext, 1]]) {
  button.addEventListener("click", () => {
    const horizontal = compactCases.matches;
    const distance = direction * (horizontal ? caseNav.clientWidth : caseNav.clientHeight) * .82;
    caseNav.scrollBy({
      left: horizontal ? distance : 0,
      top: horizontal ? 0 : distance,
      behavior: reducedMotion.matches ? "instant" : "smooth",
    });
  });
}
latestCase.addEventListener("click", () => {
  caseFilter.value = "new";
  updateCaseFilter();
  caseNav.scrollTo(caseNav.scrollWidth, caseNav.scrollHeight);
});
caseNav.addEventListener("keydown", event => {
  if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
  const tabs = [...caseNav.querySelectorAll("button:not([hidden])")];
  const from = tabs.indexOf(document.activeElement);
  if (from < 0) return;
  event.preventDefault();
  const last = tabs.length - 1;
  const previous = Math.max(0, from - 1), next = Math.min(last, from + 1);
  const target = {ArrowLeft: previous, ArrowUp: previous, ArrowRight: next, ArrowDown: next,
    Home: 0, End: last}[event.key];
  tabs[target].focus();
  tabs[target].click();
});

function renderCredits(scenes) {
  const nodes = scenes.map(scene => {
    const li = document.createElement("li");
    const processed = {
      video: "Frames sampled and resized.",
      photo: "Tone-mapped and resized.",
      dataset: "RGB panoramas sampled and resized.",
    }[scene.source.kind] ?? "Resized.";
    li.append(`${scene.title} — `, ...creditParts(scene.source), `. ${processed}`);
    return li;
  });
  ui["credits-list"].replaceChildren(...nodes);
}

let manifestLoading = false;

async function updateDemos() {
  if (manifestLoading) return;
  manifestLoading = true;
  try {
    const response = await fetch("./assets/scenes.json", {cache: "no-store"});
    if (!response.ok) throw new Error("Scene manifest is not available");
    // Older cached copies of the viewer still read the original cloud.ply.
    const {featured, scenes} = await response.json();
    for (const scene of scenes) {
      if (scene.denseCloud) Object.assign(scene, scene.denseCloud);
    }
    if (!scenes.length) throw new Error("Scene manifest is empty");
    if (scenes.some(scene => !caseTabs.has(scene.id))) {
      addTabs(scenes);
      renderCredits(scenes);
    }
    if (!current) {
      const hero = scenes.find(scene => scene.id === featured) ?? scenes[0];
      const params = new URLSearchParams(location.search);
      await selectScene(caseTabs.get(params.get("case"))?.scene ?? hero, params.get("play") === "room");
    }
  } catch {
    if (!current) setViewerStatus("The interactive scenes could not be loaded.");
  } finally {
    manifestLoading = false;
  }
}

function pollDemos() {
  if (!document.hidden) updateDemos();
}

const demo = byId("demo-video");
const playFilm = byId("play-film");
demo.controls = false;
playFilm.hidden = false;

function showDemoControls() {
  const restoreFocus = document.activeElement === playFilm;
  demo.controls = true;
  playFilm.hidden = true;
  if (restoreFocus) demo.focus({preventScroll: true});
}

playFilm.addEventListener("click", async () => {
  try {
    await demo.play();
  } catch {
    showDemoControls();
  }
});
demo.addEventListener("play", showDemoControls, {once: true});

byId("copy-citation").addEventListener("click", async () => {
  const code = byId("citation-code");
  const button = byId("copy-citation");
  let copied = false;
  try {
    await navigator.clipboard.writeText(code.textContent);
    copied = true;
  } catch {
    const range = document.createRange();
    range.selectNodeContents(code);
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    try { copied = document.execCommand("copy"); } catch {}
    if (copied) selection.removeAllRanges();
  }
  button.textContent = copied ? "Copied" : "Selected";
  byId("copy-status").textContent = copied ? "BibTeX copied." : "BibTeX selected. Use your copy shortcut.";
  setTimeout(() => { button.textContent = "Copy BibTeX"; }, 1800);
});

updateDemos();
document.addEventListener("visibilitychange", pollDemos);
setInterval(pollDemos, 4000);
