import * as THREE from "https://esm.sh/three@0.162.0";
import {
  createDuckModel,
  disposeDuckRig,
  computeFramingSphere,
  frameCameraToSphere,
} from "/shared/duckPreview.js";

const THUMB_WIDTH = 384;
const THUMB_HEIGHT = 288;
const MAX_CACHE_ENTRIES = 300;

let shared = null;
const cache = new Map();
const queue = [];
const jobsByElement = new WeakMap();
let running = false;

function hashString(value) {
  let hash = 0;
  const text = String(value || "");
  for (let index = 0; index < text.length; index += 1) {
    hash = (hash * 31 + text.charCodeAt(index)) | 0;
  }
  return Math.abs(hash);
}

function skinSlugs(duck) {
  if (Array.isArray(duck.skins)) {
    return duck.skins
      .map((entry) => (typeof entry === "string" ? entry : entry?.slug))
      .filter(Boolean)
      .sort();
  }

  return Object.entries(duck.notes?.skins || {})
    .filter(([, enabled]) => enabled)
    .map(([id]) => id)
    .sort();
}

function appearanceKey(duck) {
  return JSON.stringify({
    id: duck._id,
    colors: duck.body || {},
    derpy: Boolean(duck.derpy),
    skins: skinSlugs(duck),
  });
}

function getSharedRenderer() {
  if (shared) {
    return shared;
  }

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(1);
  renderer.setSize(THUMB_WIDTH, THUMB_HEIGHT, false);

  renderer.domElement.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    shared = null;
    cache.clear();
  });

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#f8fafc");

  const camera = new THREE.PerspectiveCamera(
    45,
    THUMB_WIDTH / THUMB_HEIGHT,
    0.1,
    100,
  );

  const ambient = new THREE.AmbientLight("#ffffff", 0.86);
  const key = new THREE.DirectionalLight("#ffffff", 0.95);
  key.position.set(3, 4, 5);
  const fill = new THREE.DirectionalLight("#ffffff", 0.4);
  fill.position.set(-4, 1.4, -3);
  scene.add(ambient, key, fill);

  const pivot = new THREE.Group();
  scene.add(pivot);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(1.95, 64),
    new THREE.MeshBasicMaterial({ color: "#dbe5ef" }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  scene.add(ground);

  shared = { renderer, scene, camera, pivot };
  return shared;
}

async function renderThumbnail(duck) {
  const { renderer, scene, camera, pivot } = getSharedRenderer();

  const model = await createDuckModel({
    colors: duck.body || {},
    derpy: Boolean(duck.derpy),
    skins: duck.skins || [],
  });

  pivot.add(model);
  pivot.rotation.y = 0;
  pivot.updateMatrixWorld(true);
  const sphere = computeFramingSphere(model);
  pivot.rotation.y = 0.55 + (hashString(duck._id) % 23) / 100;
  frameCameraToSphere(camera, sphere);

  const output = document.createElement("canvas");
  output.width = THUMB_WIDTH;
  output.height = THUMB_HEIGHT;

  try {
    renderer.render(scene, camera);
    const context = output.getContext("2d");
    if (context) {
      context.drawImage(renderer.domElement, 0, 0, THUMB_WIDTH, THUMB_HEIGHT);
    }
  } finally {
    pivot.remove(model);
    disposeDuckRig(model);
  }

  return output;
}

function drawJob(job, image) {
  const context = job.canvas.getContext("2d");
  if (context) {
    context.clearRect(0, 0, job.canvas.width, job.canvas.height);
    context.drawImage(image, 0, 0, job.canvas.width, job.canvas.height);
  }
  job.placeholder.remove();
}

function enqueue(job) {
  if (cache.has(job.key)) {
    drawJob(job, cache.get(job.key));
    return;
  }

  if (!queue.includes(job)) {
    queue.push(job);
  }

  void pump();
}

async function pump() {
  if (running) {
    return;
  }

  running = true;

  try {
    while (queue.length > 0) {
      const job = queue.shift();
      if (!job || job.cancelled) {
        continue;
      }

      if (cache.has(job.key)) {
        drawJob(job, cache.get(job.key));
        continue;
      }

      try {
        const image = await renderThumbnail(job.duck);
        if (cache.size >= MAX_CACHE_ENTRIES) {
          const oldest = cache.keys().next().value;
          if (oldest !== undefined) {
            cache.delete(oldest);
          }
        }
        cache.set(job.key, image);
        if (!job.cancelled) {
          drawJob(job, image);
        }
      } catch (error) {
        if (!job.cancelled) {
          job.placeholder.textContent = "3D preview unavailable.";
        }
      }

      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  } finally {
    running = false;
  }
}

const observer =
  typeof IntersectionObserver === "undefined"
    ? null
    : new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) {
              continue;
            }
            const job = jobsByElement.get(entry.target);
            if (!job) {
              continue;
            }
            observer.unobserve(entry.target);
            enqueue(job);
          }
        },
        { rootMargin: "160px" },
      );

export function mountDuckThumbnail(container, duck) {
  container.replaceChildren();

  const placeholder = document.createElement("div");
  placeholder.className = "duck-thumb-placeholder";
  placeholder.textContent = "Loading preview...";

  const canvas = document.createElement("canvas");
  canvas.className = "duck-thumb-canvas";
  canvas.width = THUMB_WIDTH;
  canvas.height = THUMB_HEIGHT;

  container.append(placeholder, canvas);

  const job = {
    container,
    canvas,
    placeholder,
    duck,
    key: appearanceKey(duck),
    cancelled: false,
  };

  jobsByElement.set(container, job);

  if (cache.has(job.key)) {
    drawJob(job, cache.get(job.key));
  } else if (observer) {
    observer.observe(container);
  } else {
    enqueue(job);
  }

  return {
    dispose() {
      job.cancelled = true;
      observer?.unobserve(container);
      jobsByElement.delete(container);
      container.replaceChildren();
    },
  };
}
