import { PointView, readCloud } from "./point-view.js";

const element = id => document.getElementById(id);
const section = element("long-route");
const routeAsset = name => new URL(`./assets/route/${name}`, import.meta.url);
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const count = new Intl.NumberFormat("en");
let route, view, frame = 0, isPlaying = false, follow = false, timer;
let overview, displayOnly = false;

function updateMap() {
  const canvas = element("route-chart");
  const ratio = Math.min(window.devicePixelRatio, 2);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.fillStyle = "#0d171a";
  ctx.fillRect(0, 0, w, h);

  const { path, lo, hi } = overview;
  const s = Math.min((w - 28) / Math.max(hi[0] - lo[0], .01),
                     (h - 20) / Math.max(hi[1] - lo[1], .01));
  const left = (w - (hi[0] - lo[0]) * s) / 2;
  const top = (h - (hi[1] - lo[1]) * s) / 2;
  const xy = n => [left + (path[n][0] - lo[0]) * s, top + (path[n][1] - lo[1]) * s];
  function stroke(end, color) {
    ctx.beginPath();
    ctx.moveTo(...xy(0));
    for (let i = 1; i < end; i++) ctx.lineTo(...xy(i));
    ctx.lineWidth = 2.1;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  stroke(path.length, "#344c4c");
  stroke(frame + 1, "#91ecd2");
  ctx.beginPath();
  ctx.arc(...xy(0), 3, 0, Math.PI * 2);
  ctx.fillStyle = "#a4d8ce";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(...xy(frame), 4, 0, Math.PI * 2);
  ctx.fillStyle = "#ffe6a6";
  ctx.fill();
}

function overviewMap(cameras) {
  const path = cameras.map(cam => [cam.center[0], cam.center[2]]);
  const driftX = Math.max(...path.map(p => p[0])) - Math.min(...path.map(p => p[0]));
  const driftZ = Math.max(...path.map(p => p[1])) - Math.min(...path.map(p => p[1]));
  if (driftZ > driftX * 1.25) {
    for (const p of path) [p[0], p[1]] = [-p[1], p[0]];
  }
  return { path, lo: [0,1].map(axis => Math.min(...path.map(p => p[axis]))),
    hi: [0,1].map(axis => Math.max(...path.map(p => p[axis]))) };
}

function followView() {
  if (!view || !follow) return;
  const previous = route.cameras[Math.max(0, frame - 2)].center;
  const later = route.cameras[Math.min(route.cameras.length - 1, frame + 3)].center;
  const yaw = Math.atan2(previous[0] - later[0], previous[2] - later[2]);
  const center = route.cameras[frame].center;
  const cameraDistance = route.followDistance || 0.33;
  view.setPose(yaw, 0.50, cameraDistance, [center[0], center[1] - 0.016, center[2]]);
}

function chooseFrame(i) {
  frame = Math.max(0, Math.min(route.frames.length - 1, i));
  const source = route.frames[frame];
  const image = element("route-rgb");
  image.src = routeAsset(source.image).href;
  image.alt = `Equirectangular input for route view ${frame + 1}`;
  element("route-frame").value = frame;
  element("route-frame").setAttribute("aria-valuetext", `View ${frame + 1} of ${route.frames.length}`);
  element("route-counter").textContent = `${frame + 1} / ${route.frames.length}`;
  element("route-source-frame").textContent = source.source;
  element("route-point-count").textContent = view && !displayOnly
    ? `${count.format(route.pointCounts[frame])} points` : "";
  if (view && !displayOnly) {
    view.setPointCount(route.pointCounts[frame]);
    view.setPathLength(frame + 1);
    view.highlight(frame);
    followView();
  }
  updateMap();
  if (isPlaying) for (const next of route.frames.slice(frame + 1, frame + 3)) {
    new Image().src = routeAsset(next.image).href;
  }
}

function pause() {
  clearInterval(timer);
  isPlaying = false;
  element("route-play").textContent = "Play route";
  element("route-play").setAttribute("aria-pressed", "false");
}

function togglePlay() {
  if (isPlaying) {
    pause();
    return;
  }
  isPlaying = true;
  if (frame === route.frames.length - 1) chooseFrame(0);
  element("route-play").textContent = "Pause route";
  element("route-play").setAttribute("aria-pressed", "true");
  timer = setInterval(() => {
    chooseFrame(frame + 1);
    if (frame === route.frames.length - 1) pause();
  }, 145);
}

async function loadGeometry() {
  const cv = element("route-cloud");
  try {
    view = new PointView(cv);
    const data = await readCloud(routeAsset("cloud.ply"));
    if (data.count !== route.points) throw new Error("Point count mismatch");
    cv.hidden = false;
    view.resize();
    view.setCloud(data, route);
    element("route-poster").hidden = true;
    element("route-status").hidden = true;
    element("route-follow").disabled = false;
    chooseFrame(frame);
    view.render();
  } catch {
    displayOnly = true;
    cv.hidden = true;
    element("route-status").textContent = "Static map preview";
    element("route-status").hidden = false;
  }
}

async function attachRoute() {
  const response = await fetch(routeAsset("route.json"));
  if (!response.ok) throw new Error("Route data unavailable");
  route = await response.json();
  const credit = element("route-credit");
  element("route-title").textContent = route.title;
  const seconds = Math.round(route.sourceSummary.source_seconds);
  const duration = `${Math.floor(seconds / 60)}m ${seconds % 60}s recording`;
  const details = [route.routeLabel, duration, `${count.format(route.frames.length)} sampled panoramas`];
  element("route-meta").textContent = details.join(" · ");
  element("route-poster").src = routeAsset("overview.webp").href;
  element("route-download").href = routeAsset("cloud.ply").href;
  element("route-movie").href = routeAsset("drive.mp4").href;
  element("route-movie").hidden = !route.movie;
  const links = [
    ["YUTO MMS", route.source.url],
    ["CC BY-NC-SA 4.0", route.source.licenseUrl],
  ].map(([label, url]) => {
    const link = document.createElement("a");
    link.href = url;
    link.textContent = label;
    return link;
  });
  credit.replaceChildren("Panoramas by Zhang et al., AUSM Lab · ", links[0], " · ", links[1],
    ". The resized frames, point cloud, and video are shared under the same license.");
  overview = overviewMap(route.cameras);
  const range = element("route-frame");
  range.max = route.frames.length - 1;
  range.addEventListener("input", () => {
    pause();
    chooseFrame(Number(range.value));
  });
  element("route-follow").addEventListener("click", () => {
    follow = !follow;
    element("route-follow").setAttribute("aria-pressed", String(follow));
    if (follow) followView();
    else view?.reset();
  });
  element("route-overview").addEventListener("click", () => {
    pause();
    follow = false;
    element("route-follow").setAttribute("aria-pressed", "false");
    view?.reset();
    chooseFrame(route.frames.length - 1);
  });
  element("route-play").addEventListener("click", togglePlay);
  reducedMotion.addEventListener("change", event => { if (event.matches) pause(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });
  const canvas = element("route-cloud");
  canvas.addEventListener("keydown", event => {
    if (!view || displayOnly || !["ArrowRight","ArrowLeft","ArrowUp","ArrowDown","+","=","-"].includes(event.key)) return;
    event.preventDefault();
    view.move(event.key);
  });
  canvas.addEventListener("pointerdown", () => {
    if (follow) element("route-follow").click();
  });
  section.hidden = false;
  element("route-nav").hidden = false;
  new ResizeObserver(updateMap).observe(element("route-chart"));
  chooseFrame(route.frames.length - 1);
  const observer = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) {
      observer.disconnect();
      loadGeometry();
    }
  }, {rootMargin: "220px"});
  observer.observe(section);
  const stop = new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) pause(); });
  stop.observe(section);
}

attachRoute().catch(error => {
  console.warn(error.message);
});
