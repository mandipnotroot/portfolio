import { geoDistance, geoGraticule, geoOrthographic, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import topologyData from "world-atlas/land-110m.json";

const HOME = { longitude: 80, latitude: 20 };
const KATHMANDU: [number, number] = [85.324, 27.717];
const FRAME_MS = 1000 / 30;

export function initGlobe(figure: HTMLElement, reducedMotion: boolean): () => void {
  const globe = figure.querySelector<HTMLElement>(".location-globe");
  const svg = globe?.querySelector<SVGSVGElement>("svg");
  const grid = svg?.querySelector<SVGGElement>(".globe-grid");
  const land = svg?.querySelector<SVGPathElement>(".globe-land");
  const marker = svg?.querySelector<SVGCircleElement>(".globe-marker");
  const ring = svg?.querySelector<SVGCircleElement>(".globe-marker-ring");
  const leader = svg?.querySelector<SVGPathElement>(".globe-leader");
  const leaderEnd = svg?.querySelector<SVGCircleElement>(".globe-leader-end");
  const hint = figure.querySelector<HTMLElement>(".location-hint");
  const reset = figure.querySelector<HTMLButtonElement>(".location-reset");
  if (!globe || !svg || !grid || !land || !marker || !ring || !leader || !leaderEnd || !hint || !reset) {
    return () => {};
  }

  const topology = topologyData as unknown as Parameters<typeof feature>[0];
  const world = feature(topology, topology.objects.land);
  const projection = geoOrthographic().translate([220, 220]).scale(171).clipAngle(90).precision(2);
  const path = geoPath(projection).digits(1);
  const graticule = geoGraticule().step([30, 30])();
  const gridPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
  const originalGrid = Array.from(grid.childNodes);
  const originalLand = land.getAttribute("d") ?? "";
  const originalLabel = globe.getAttribute("aria-label") ?? "";
  grid.replaceChildren(gridPath);

  const controller = new AbortController();
  const options = { signal: controller.signal };
  const canAnimate = !reducedMotion && "IntersectionObserver" in window;
  let longitude = canAnimate ? 30 : HOME.longitude;
  let latitude = HOME.latitude;
  let activePointer = -1;
  let previousX = 0;
  let previousY = 0;
  let pendingX = 0;
  let pendingY = 0;
  let dragDistance = 0;
  let frame = 0;
  let lastPaint = 0;
  let animationStart = 0;
  let animationFromLongitude = 0;
  let animationFromLatitude = 0;
  let animationToLongitude = 0;
  let animationToLatitude = 0;
  let animationDuration = 0;
  let disposed = false;

  const render = (): void => {
    projection.rotate([-longitude, -latitude]);
    land.setAttribute("d", path(world) ?? "");
    gridPath.setAttribute("d", path(graticule) ?? "");

    const visible = geoDistance([longitude, latitude], KATHMANDU) < Math.PI / 2 - 0.015;
    marker.style.visibility = visible ? "visible" : "hidden";
    ring.style.visibility = marker.style.visibility;
    leader.style.visibility = marker.style.visibility;
    leaderEnd.style.visibility = marker.style.visibility;
    if (visible) {
      const point = projection(KATHMANDU);
      if (point) {
        const [x, y] = point;
        marker.setAttribute("cx", x.toFixed(1));
        marker.setAttribute("cy", y.toFixed(1));
        ring.setAttribute("cx", x.toFixed(1));
        ring.setAttribute("cy", y.toFixed(1));
        leader.setAttribute("d", `M${(x + 12).toFixed(1)} ${y.toFixed(1)}L${Math.max(x + 24, 350).toFixed(1)} 172H413`);
      }
    }
  };

  const cancelFrame = (): void => {
    cancelAnimationFrame(frame);
    frame = 0;
    animationDuration = 0;
    pendingX = 0;
    pendingY = 0;
  };

  const animate = (now: number): void => {
    if (animationStart === 0) animationStart = now;
    if (now - lastPaint >= FRAME_MS || now - animationStart >= animationDuration) {
      const progress = Math.min(1, (now - animationStart) / animationDuration);
      const eased = 1 - Math.pow(1 - progress, 3);
      longitude = animationFromLongitude + (animationToLongitude - animationFromLongitude) * eased;
      latitude = animationFromLatitude + (animationToLatitude - animationFromLatitude) * eased;
      render();
      lastPaint = now;
      if (progress >= 1) {
        frame = 0;
        animationDuration = 0;
        return;
      }
    }
    frame = requestAnimationFrame(animate);
  };

  const animateTo = (targetLongitude: number, targetLatitude: number, duration: number): void => {
    cancelFrame();
    if (duration === 0) {
      longitude = targetLongitude;
      latitude = targetLatitude;
      render();
      return;
    }
    animationFromLongitude = longitude;
    animationFromLatitude = latitude;
    animationToLongitude = targetLongitude;
    animationToLatitude = targetLatitude;
    animationDuration = duration;
    animationStart = 0;
    frame = requestAnimationFrame(animate);
  };

  const drawDrag = (now: number): void => {
    if (now - lastPaint < FRAME_MS) {
      frame = requestAnimationFrame(drawDrag);
      return;
    }
    longitude = ((longitude - pendingX * 0.42 + 540) % 360) - 180;
    latitude = Math.max(-70, Math.min(70, latitude + pendingY * 0.3));
    pendingX = 0;
    pendingY = 0;
    render();
    lastPaint = now;
    frame = 0;
  };

  const recenter = (): void => {
    reset.hidden = true;
    hint.hidden = false;
    const shortestTurn = ((HOME.longitude - longitude + 540) % 360) - 180;
    animateTo(longitude + shortestTurn, HOME.latitude, reducedMotion ? 0 : 850);
  };

  globe.classList.add("is-interactive");
  globe.setAttribute("role", "button");
  globe.setAttribute("tabindex", "0");
  globe.setAttribute("aria-label", "Rotate Earth. Drag or use arrow keys to explore. Press Home to find Kathmandu.");
  if (canAnimate) {
    figure.classList.add("location-approach");
  } else {
    hint.hidden = false;
  }
  render();

  let entranceObserver: IntersectionObserver | null = null;
  if (figure.classList.contains("location-approach")) {
    entranceObserver = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      entranceObserver?.disconnect();
      requestAnimationFrame(() => {
        if (disposed) return;
        figure.classList.add("is-arrived");
        hint.hidden = false;
        animateTo(HOME.longitude, HOME.latitude, 1400);
      });
    }, { threshold: 0.15 });
    entranceObserver.observe(figure);
  }

  globe.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    const rect = svg.getBoundingClientRect();
    const x = (event.clientX - rect.left) * 440 / rect.width - 220;
    const y = (event.clientY - rect.top) * 440 / rect.height - 220;
    if (x * x + y * y > 171 * 171) return;
    cancelFrame();
    figure.classList.add("is-arrived");
    activePointer = event.pointerId;
    dragDistance = 0;
    previousX = event.clientX;
    previousY = event.clientY;
    globe.setPointerCapture(event.pointerId);
    globe.classList.add("is-dragging");
  }, options);

  globe.addEventListener("pointermove", (event) => {
    if (event.pointerId !== activePointer) return;
    const dx = event.clientX - previousX;
    const dy = event.clientY - previousY;
    pendingX += dx;
    pendingY += dy;
    dragDistance += Math.abs(dx) + Math.abs(dy);
    previousX = event.clientX;
    previousY = event.clientY;
    if (Math.abs(pendingX) + Math.abs(pendingY) > 0 && frame === 0) {
      frame = requestAnimationFrame(drawDrag);
    }
    if (dragDistance > 3) {
      reset.hidden = false;
      hint.hidden = true;
    }
  }, options);

  const release = (event: PointerEvent): void => {
    if (event.pointerId !== activePointer) return;
    activePointer = -1;
    globe.classList.remove("is-dragging");
    if (globe.hasPointerCapture(event.pointerId)) globe.releasePointerCapture(event.pointerId);
  };
  globe.addEventListener("pointerup", release, options);
  globe.addEventListener("pointercancel", release, options);

  globe.addEventListener("keydown", (event) => {
    const step = 12;
    if (event.key === "Home" || event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      recenter();
    } else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
      event.preventDefault();
      cancelFrame();
      longitude = ((longitude + (event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0) + 540) % 360) - 180;
      latitude = Math.max(-70, Math.min(70, latitude + (event.key === "ArrowUp" ? step : event.key === "ArrowDown" ? -step : 0)));
      render();
      reset.hidden = false;
      hint.hidden = true;
    }
  }, options);

  reset.addEventListener("click", recenter, options);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) return;
    const finishing = animationDuration > 0;
    const targetLongitude = animationToLongitude;
    const targetLatitude = animationToLatitude;
    cancelFrame();
    if (finishing) {
      longitude = targetLongitude;
      latitude = targetLatitude;
      render();
    }
  }, options);

  return () => {
    disposed = true;
    controller.abort();
    entranceObserver?.disconnect();
    cancelFrame();
    grid.replaceChildren(...originalGrid);
    land.setAttribute("d", originalLand);
    for (const element of [marker, ring, leader, leaderEnd]) element.style.removeProperty("visibility");
    marker.setAttribute("cx", "234");
    marker.setAttribute("cy", "197");
    ring.setAttribute("cx", "234");
    ring.setAttribute("cy", "197");
    leader.setAttribute("d", "M246 197h77l25-25h65");
    globe.classList.remove("is-interactive", "is-dragging");
    globe.removeAttribute("tabindex");
    globe.setAttribute("role", "img");
    globe.setAttribute("aria-label", originalLabel);
    figure.classList.remove("location-approach", "is-arrived");
    hint.hidden = true;
    reset.hidden = true;
  };
}
