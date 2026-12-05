import { useEffect, useRef } from "react";
import clsx from "clsx";

type Waypoint = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  clay: boolean;
};

/**
 * Pointer-reactive canvas for the login page: a quiet waypoint field that
 * leans toward the cursor and draws a fading route trail. It rests completely
 * still when the visitor prefers reduced motion.
 */
export function LoginBackdrop({
  className,
  ignoreSelector,
}: {
  className?: string;
  ignoreSelector?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const el: HTMLCanvasElement = canvas;

    let maybeCtx: CanvasRenderingContext2D | null = null;
    try {
      maybeCtx = el.getContext("2d");
    } catch {
      return;
    }
    if (!maybeCtx) return;
    const ctx: CanvasRenderingContext2D = maybeCtx;

    const reduceMotion =
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;

    let width = 1;
    let height = 1;
    let frame = 0;
    let waypoints: Waypoint[] = [];
    const pointer = { x: 0, y: 0, targetX: 0, targetY: 0, active: false };
    const trail: { x: number; y: number }[] = [];

    function seedWaypoints() {
      waypoints = Array.from({ length: 34 }, (_, index) => ({
        x: Math.random(),
        y: Math.random(),
        vx: (Math.random() - 0.5) * 0.00035,
        vy: (Math.random() - 0.5) * 0.00035,
        r: 1.2 + Math.random() * 1.4,
        clay: index % 11 === 0,
      }));
    }

    function resize() {
      const rect = el.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      el.width = Math.round(width * dpr);
      el.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!waypoints.length) seedWaypoints();
      if (reduceMotion) draw();
    }

    function draw() {
      ctx.clearRect(0, 0, width, height);

      if (!reduceMotion) {
        pointer.x += (pointer.targetX - pointer.x) * 0.075;
        pointer.y += (pointer.targetY - pointer.y) * 0.075;
      }

      const haloX = pointer.active ? pointer.x : width * 0.68;
      const haloY = pointer.active ? pointer.y : height * 0.42;
      const halo = ctx.createRadialGradient(haloX, haloY, 0, haloX, haloY, Math.max(width, height) * 0.46);
      halo.addColorStop(0, "rgba(63, 116, 245, 0.09)");
      halo.addColorStop(0.55, "rgba(63, 116, 245, 0.03)");
      halo.addColorStop(1, "rgba(63, 116, 245, 0)");
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, width, height);

      // Fine waypoint grid, nudged away from the pointer.
      const gap = 30;
      ctx.fillStyle = "#0f172a";
      for (let x = gap / 2; x < width; x += gap) {
        for (let y = gap / 2; y < height; y += gap) {
          let px = x;
          let py = y;
          if (pointer.active && !reduceMotion) {
            const dx = x - pointer.x;
            const dy = y - pointer.y;
            const distance = Math.hypot(dx, dy) || 1;
            const push = Math.max(0, 1 - distance / 170) * 9;
            px += (dx / distance) * push;
            py += (dy / distance) * push;
          }
          ctx.globalAlpha = 0.07;
          ctx.fillRect(px, py, 1, 1);
        }
      }
      ctx.globalAlpha = 1;

      // Slow-drifting waypoints with hairline connections.
      const points = waypoints.map((point) => {
        if (!reduceMotion) {
          point.x += point.vx * (1000 / 60);
          point.y += point.vy * (1000 / 60);
          if (point.x < 0.02 || point.x > 0.98) point.vx *= -1;
          if (point.y < 0.02 || point.y > 0.98) point.vy *= -1;
          point.x = Math.min(0.98, Math.max(0.02, point.x));
          point.y = Math.min(0.98, Math.max(0.02, point.y));
        }
        return { x: point.x * width, y: point.y * height, r: point.r, clay: point.clay };
      });

      for (let i = 0; i < points.length; i += 1) {
        for (let j = i + 1; j < points.length; j += 1) {
          const dx = points[i].x - points[j].x;
          const dy = points[i].y - points[j].y;
          const distance = Math.hypot(dx, dy);
          if (distance > 150) continue;
          ctx.globalAlpha = (1 - distance / 150) * 0.16;
          ctx.strokeStyle = "#2558e6";
          ctx.lineWidth = 0.6;
          ctx.beginPath();
          ctx.moveTo(points[i].x, points[i].y);
          ctx.lineTo(points[j].x, points[j].y);
          ctx.stroke();
        }
      }

      for (const point of points) {
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = point.clay ? "#c2703b" : "#3f74f5";
        ctx.beginPath();
        ctx.arc(point.x, point.y, point.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // A faint route back to the pointer.
      if (pointer.active && !reduceMotion) {
        for (const point of points) {
          const distance = Math.hypot(point.x - pointer.x, point.y - pointer.y);
          if (distance > 190) continue;
          ctx.globalAlpha = (1 - distance / 190) * 0.22;
          ctx.strokeStyle = "#2558e6";
          ctx.lineWidth = 0.7;
          ctx.beginPath();
          ctx.moveTo(point.x, point.y);
          ctx.lineTo(pointer.x, pointer.y);
          ctx.stroke();
        }
      }

      if (trail.length > 1) {
        ctx.lineCap = "round";
        for (let index = 1; index < trail.length; index += 1) {
          const progress = index / trail.length;
          ctx.globalAlpha = progress * 0.32;
          ctx.strokeStyle = "#2558e6";
          ctx.lineWidth = 1 + progress * 1.6;
          ctx.beginPath();
          ctx.moveTo(trail[index - 1].x, trail[index - 1].y);
          ctx.lineTo(trail[index].x, trail[index].y);
          ctx.stroke();
        }
      }

      if (pointer.active) {
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = "#2558e6";
        ctx.beginPath();
        ctx.arc(pointer.x, pointer.y, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    function loop() {
      draw();
      frame = window.requestAnimationFrame(loop);
    }

    function onPointerMove(event: PointerEvent) {
      const rect = el.getBoundingClientRect();
      pointer.targetX = event.clientX - rect.left;
      pointer.targetY = event.clientY - rect.top;
      const overPanel =
        ignoreSelector &&
        event.target instanceof Element &&
        Boolean(event.target.closest(ignoreSelector));
      const inside =
        !overPanel &&
        pointer.targetX >= 0 &&
        pointer.targetY >= 0 &&
        pointer.targetX <= rect.width &&
        pointer.targetY <= rect.height;
      pointer.active = inside;
      if (inside) {
        trail.push({ x: pointer.targetX, y: pointer.targetY });
        if (trail.length > 18) trail.shift();
      } else if (trail.length) {
        trail.shift();
      }
    }

    resize();
    window.addEventListener("resize", resize);
    if (!reduceMotion) {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      frame = window.requestAnimationFrame(loop);
    }

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
    };
  }, [ignoreSelector]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={clsx("pointer-events-none absolute inset-0 h-full w-full", className)}
    />
  );
}
