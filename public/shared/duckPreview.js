import * as THREE from "https://esm.sh/three@0.162.0";
import { MTLLoader } from "https://esm.sh/three@0.162.0/examples/jsm/loaders/MTLLoader.js";
import { OBJLoader } from "https://esm.sh/three@0.162.0/examples/jsm/loaders/OBJLoader.js";

const MODEL_MTL_PATH = "/models/duck.mtl";
const MODEL_OBJ_PATH = "/models/duck.obj";

const mtlLoader = new MTLLoader();
const objLoader = new OBJLoader();

let templatePromise = null;
let cachedRigTransform = null;

function toHex(color) {
  const colorDict = {
    red: "#FF0000",
    yellow: "#FFFF00",
    green: "#008000",
    blue: "#0000FF",
    brown: "#8B4513",
    purple: "#800080",
    pink: "#FFC0CB",
  };
  if (!(color.toLowerCase() in colorDict)) {
    return colorDict["yellow"];
  }
  return colorDict[color];
}

function asArray(material) {
  if (!material) {
    return [];
  }

  return Array.isArray(material) ? material : [material];
}

function cloneMaterials(mesh) {
  if (!mesh.isMesh || !mesh.material) {
    return;
  }

  if (Array.isArray(mesh.material)) {
    mesh.material = mesh.material.map((material) => material.clone());
    return;
  }

  mesh.material = mesh.material.clone();
}

function normalizeName(value) {
  return String(value || "").toLowerCase();
}

function partColorForMesh(mesh, colors) {
  const meshName = normalizeName(mesh.name);

  if (meshName.includes("head") || meshName.includes("beak")) {
    return toHex(colors.head, "#f0d35f");
  }

  if (meshName.includes("front_right")) {
    return toHex(colors.frontRight, "#d88f3d");
  }

  if (meshName.includes("front_left")) {
    return toHex(colors.frontLeft, "#e9bc4f");
  }

  if (meshName.includes("rear_right")) {
    return toHex(colors.rearRight, "#6f4b1f");
  }

  if (meshName.includes("rear_left")) {
    return toHex(colors.rearLeft, "#9f6f2b");
  }

  return null;
}

function setMaterialColor(material, colorHex) {
  if (!material || !material.color) {
    return;
  }

  material.color.set(colorHex);
}

function applyColorsAndDerpy(root, colors, derpy) {
  root.traverse((node) => {
    if (!node.isMesh) {
      return;
    }

    const colorHex = partColorForMesh(node, colors || {});
    const materials = asArray(node.material);

    for (const material of materials) {
      const materialName = normalizeName(material?.name);

      if (materialName.includes("derpy")) {
        node.visible = Boolean(derpy);
      } else if (materialName.includes("normal_pupil")) {
        node.visible = !derpy;
      }

      if (colorHex) {
        setMaterialColor(material, colorHex);
      }
    }
  });
}

const SKIN_ORDER = ["luffy_hat", "darth_vader", "santa_hat"];
const SKIN_SHAPES = ["cone", "dome", "box"];

function normalizeSkinIds(skins) {
  if (Array.isArray(skins)) {
    return skins
      .map((entry) => (typeof entry === "string" ? entry : entry?.slug))
      .filter(Boolean);
  }

  if (skins && typeof skins === "object") {
    return Object.entries(skins)
      .filter(([, enabled]) => enabled)
      .map(([id]) => id);
  }

  return [];
}

function hashString(value) {
  let hash = 0;
  const text = String(value || "");
  for (let index = 0; index < text.length; index += 1) {
    hash = (hash * 31 + text.charCodeAt(index)) | 0;
  }
  return Math.abs(hash);
}

function skinMaterial(color) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.72,
    metalness: 0.05,
  });
}

function buildStrawHat() {
  const group = new THREE.Group();

  const brim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 0.95, 0.06, 32),
    skinMaterial("#e2b64b"),
  );
  brim.position.y = 0.03;

  const crown = new THREE.Mesh(
    new THREE.ConeGeometry(0.56, 0.44, 24),
    skinMaterial("#eac45c"),
  );
  crown.position.y = 0.28;

  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(0.58, 0.58, 0.09, 24),
    skinMaterial("#b4232c"),
  );
  band.position.y = 0.12;

  group.add(brim, crown, band);
  return group;
}

function buildVaderHelmet() {
  const group = new THREE.Group();

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.62, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2),
    skinMaterial("#151515"),
  );
  dome.position.y = 0.06;

  const flare = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.72, 0.18, 28),
    skinMaterial("#0f0f0f"),
  );
  flare.position.y = 0.04;

  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.52, 0.12, 0.16),
    skinMaterial("#2b2b2b"),
  );
  visor.position.set(0, 0.3, 0.5);

  group.add(flare, dome, visor);
  return group;
}

function buildSantaHat() {
  const group = new THREE.Group();

  const brim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.7, 0.7, 0.16, 28),
    skinMaterial("#f8fafc"),
  );
  brim.position.y = 0.08;

  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(0.6, 0.92, 24),
    skinMaterial("#c81e2b"),
  );
  cone.position.y = 0.54;

  const pompom = new THREE.Mesh(
    new THREE.SphereGeometry(0.17, 18, 14),
    skinMaterial("#ffffff"),
  );
  pompom.position.y = 1.02;

  group.add(brim, cone, pompom);
  return group;
}

function buildFallbackSkin(id) {
  const hash = hashString(id);
  const shape = SKIN_SHAPES[hash % SKIN_SHAPES.length];
  const color = new THREE.Color().setHSL((hash % 360) / 360, 0.65, 0.5);
  const group = new THREE.Group();

  if (shape === "dome") {
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2),
      skinMaterial(color),
    );
    dome.position.y = 0.05;
    group.add(dome);
  } else if (shape === "box") {
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(1.05, 0.5, 1.05),
      skinMaterial(color),
    );
    box.position.y = 0.25;
    group.add(box);
  } else {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.62, 0.8, 24),
      skinMaterial(color),
    );
    cone.position.y = 0.4;
    group.add(cone);
  }

  return group;
}

function buildSkin(id, scale) {
  let group;

  if (id === "luffy_hat") {
    group = buildStrawHat();
  } else if (id === "darth_vader") {
    group = buildVaderHelmet();
  } else if (id === "santa_hat") {
    group = buildSantaHat();
  } else {
    group = buildFallbackSkin(id);
  }

  group.scale.setScalar(scale);
  return group;
}

function computeSkinAnchor(duckRig) {
  duckRig.updateMatrixWorld(true);

  const bounds = new THREE.Box3();
  let found = false;

  duckRig.traverse((node) => {
    if (!node.isMesh) {
      return;
    }
    if (!normalizeName(node.name).includes("head")) {
      return;
    }
    bounds.expandByObject(node);
    found = true;
  });

  if (!found || bounds.isEmpty()) {
    return null;
  }

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  bounds.getSize(size);
  bounds.getCenter(center);

  // The skin group is attached to duckRig, so the anchor and scale must be in
  // duckRig-local units. The bounds above are world-space, and duckRig applies
  // its own fit-scale to children, so convert back through the rig transform.
  const localTop = duckRig.worldToLocal(
    new THREE.Vector3(center.x, bounds.max.y, center.z),
  );

  const worldScale = new THREE.Vector3();
  duckRig.getWorldScale(worldScale);
  const rigScale = Math.max(worldScale.x, worldScale.y, worldScale.z) || 1;

  return {
    x: localTop.x,
    y: localTop.y,
    z: localTop.z,
    radius: (Math.max(size.x, size.z) * 0.5) / rigScale,
  };
}

function disposeSkinGroup(group) {
  group.traverse((node) => {
    if (!node.isMesh) {
      return;
    }
    if (node.geometry) {
      node.geometry.dispose();
    }
    asArray(node.material).forEach((material) => material.dispose());
  });
}

function applySkins(duckRig, skins) {
  const existing = duckRig.getObjectByName("__duck_skins");
  if (existing) {
    duckRig.remove(existing);
    disposeSkinGroup(existing);
  }

  const active = normalizeSkinIds(skins);

  if (active.length === 0) {
    return;
  }

  const anchor = duckRig.userData.skinAnchor;
  if (!anchor) {
    return;
  }

  active.sort((left, right) => {
    const leftIndex = SKIN_ORDER.indexOf(left);
    const rightIndex = SKIN_ORDER.indexOf(right);
    const leftRank = leftIndex === -1 ? SKIN_ORDER.length : leftIndex;
    const rightRank = rightIndex === -1 ? SKIN_ORDER.length : rightIndex;
    return leftRank - rightRank || left.localeCompare(right);
  });

  const group = new THREE.Group();
  group.name = "__duck_skins";

  const scale = anchor.radius * 1.3;
  const sink = anchor.radius * 0.18;
  group.position.set(anchor.x, anchor.y - sink, anchor.z);

  active.forEach((id, index) => {
    const skin = buildSkin(id, scale);
    skin.position.y = index * scale * 0.55;
    skin.traverse((node) => {
      if (node.isMesh) {
        node.userData.isSkinMesh = true;
      }
    });
    group.add(skin);
  });

  duckRig.add(group);
}

function disposeDuckRig(duckRig) {
  const skins = duckRig.getObjectByName("__duck_skins");
  if (skins) {
    disposeSkinGroup(skins);
  }

  duckRig.traverse((node) => {
    if (!node.isMesh || node.userData.isSkinMesh) {
      return;
    }
    asArray(node.material).forEach((material) => material.dispose());
  });
}

function computeFramingSphere(object) {
  object.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object);
  return box.getBoundingSphere(new THREE.Sphere());
}

function frameCameraToSphere(camera, sphere, padding = 1.18) {
  if (!sphere || !Number.isFinite(sphere.radius) || sphere.radius <= 0) {
    return;
  }

  const verticalFov = (camera.fov * Math.PI) / 180;
  const horizontalFov =
    2 * Math.atan(Math.tan(verticalFov / 2) * camera.aspect);
  const limitingFov = Math.min(verticalFov, horizontalFov);
  const distance = (sphere.radius / Math.sin(limitingFov / 2)) * padding;

  camera.position.set(
    sphere.center.x,
    sphere.center.y + sphere.radius * 0.1,
    sphere.center.z + distance,
  );
  camera.lookAt(sphere.center);
}

function fitDuckToGround(duckRig, targetSize) {
  duckRig.updateMatrixWorld(true);

  const boundsBefore = new THREE.Box3().setFromObject(duckRig);
  const size = new THREE.Vector3();
  boundsBefore.getSize(size);

  const longest = Math.max(size.x, size.y, size.z) || 1;
  const scale = targetSize / longest;
  duckRig.scale.setScalar(scale);

  duckRig.updateMatrixWorld(true);
  const boundsAfterScale = new THREE.Box3().setFromObject(duckRig);

  const centerX = (boundsAfterScale.min.x + boundsAfterScale.max.x) * 0.5;
  const centerZ = (boundsAfterScale.min.z + boundsAfterScale.max.z) * 0.5;

  duckRig.position.x -= centerX;
  duckRig.position.z -= centerZ;
  duckRig.position.y -= boundsAfterScale.min.y;
}

function collectNamedCenters(root) {
  const bounds = new THREE.Box3();
  const centers = new Map();

  root.traverse((node) => {
    if (!node.isMesh) {
      return;
    }

    const name = normalizeName(node.name);
    if (!name) {
      return;
    }

    bounds.setFromObject(node);
    if (bounds.isEmpty()) {
      return;
    }

    const center = new THREE.Vector3();
    bounds.getCenter(center);
    centers.set(name, center);
  });

  return centers;
}

function averageVectors(items) {
  if (!items.length) {
    return null;
  }

  const sum = new THREE.Vector3();
  for (const item of items) {
    sum.add(item);
  }

  return sum.multiplyScalar(1 / items.length);
}

function applyTiltLeveling(duckRig, centers) {
  const frontRight = centers.get("front_right");
  const rearRight = centers.get("rear_right");
  const frontLeft = centers.get("front_left");
  const rearLeft = centers.get("rear_left");
  const head = centers.get("head");
  const beak = centers.get("beak");

  if (!frontRight || !rearRight || !frontLeft || !rearLeft) {
    return;
  }

  const rightSide = averageVectors([frontRight, rearRight]);
  const leftSide = averageVectors([frontLeft, rearLeft]);
  if (!rightSide || !leftSide) {
    return;
  }

  const worldRight = rightSide.clone().sub(leftSide);
  const lateralDistance = Math.hypot(worldRight.x, worldRight.z);
  if (lateralDistance > 1e-6) {
    const roll = Math.atan2(rightSide.y - leftSide.y, lateralDistance);
    duckRig.rotateZ(-roll);
  }

  duckRig.updateMatrixWorld(true);
  const leveledCenters = collectNamedCenters(duckRig);

  const leveledFrontRight = leveledCenters.get("front_right");
  const leveledFrontLeft = leveledCenters.get("front_left");
  const leveledRearRight = leveledCenters.get("rear_right");
  const leveledRearLeft = leveledCenters.get("rear_left");
  const leveledHead = leveledCenters.get("head");
  const leveledBeak = leveledCenters.get("beak");

  const front = averageVectors(
    [leveledHead, leveledBeak, leveledFrontRight, leveledFrontLeft].filter(
      Boolean,
    ),
  );
  const rear = averageVectors(
    [leveledRearRight, leveledRearLeft].filter(Boolean),
  );

  if (!front || !rear) {
    return;
  }

  const worldFront = front.clone().sub(rear);
  const forwardDistance = Math.hypot(worldFront.x, worldFront.z);
  if (forwardDistance > 1e-6) {
    const pitch = Math.atan2(front.y - rear.y, forwardDistance);
    duckRig.rotateX(pitch);
  }
}

function orientDuckRig(duckRig, duckModel) {
  const centers = collectNamedCenters(duckModel);

  const front = averageVectors(
    [centers.get("head"), centers.get("beak"), centers.get("eyes")].filter(
      Boolean,
    ),
  );
  const rear = averageVectors(
    [centers.get("rear_right"), centers.get("rear_left")].filter(Boolean),
  );
  const right = averageVectors(
    [centers.get("front_right"), centers.get("rear_right")].filter(Boolean),
  );
  const left = averageVectors(
    [centers.get("front_left"), centers.get("rear_left")].filter(Boolean),
  );

  if (!front || !rear || !right || !left) {
    // Fallback for incomplete models.
    duckRig.rotation.x = -Math.PI / 2;
    return;
  }

  const modelRight = right.clone().sub(left).normalize();
  const modelFront = front.clone().sub(rear).normalize();
  let modelUp = new THREE.Vector3()
    .crossVectors(modelRight, modelFront)
    .normalize();

  if (modelUp.lengthSq() < 1e-8) {
    duckRig.rotation.x = -Math.PI / 2;
    return;
  }

  if (modelUp.y < 0) {
    modelUp.multiplyScalar(-1);
  }

  // Re-orthogonalize to ensure a clean basis before conversion.
  const frontOrtho = new THREE.Vector3()
    .crossVectors(modelUp, modelRight)
    .normalize();
  const rightOrtho = new THREE.Vector3()
    .crossVectors(frontOrtho, modelUp)
    .normalize();

  const modelBasis = new THREE.Matrix4().makeBasis(
    rightOrtho,
    modelUp,
    frontOrtho,
  );
  const alignToWorld = modelBasis.clone().invert();
  duckRig.quaternion.setFromRotationMatrix(alignToWorld);

  duckRig.updateMatrixWorld(true);
  const alignedCenters = collectNamedCenters(duckRig);
  applyTiltLeveling(duckRig, alignedCenters);
}

async function loadDuckTemplate() {
  if (templatePromise) {
    return templatePromise;
  }

  templatePromise = mtlLoader
    .loadAsync(MODEL_MTL_PATH)
    .then((materials) => {
      materials.preload();
      objLoader.setMaterials(materials);
      return objLoader.loadAsync(MODEL_OBJ_PATH);
    })
    .catch((error) => {
      templatePromise = null;
      throw error;
    });

  return templatePromise;
}

async function createDuckModel(options = {}) {
  const template = await loadDuckTemplate();
  const duckModel = template.clone(true);

  duckModel.traverse((node) => {
    if (node.isMesh) {
      cloneMaterials(node);
      node.castShadow = false;
      node.receiveShadow = false;
    }
  });

  const duckRig = new THREE.Group();
  duckRig.add(duckModel);

  if (cachedRigTransform) {
    duckRig.quaternion.copy(cachedRigTransform.quaternion);
    duckRig.scale.copy(cachedRigTransform.scale);
    duckRig.position.copy(cachedRigTransform.position);
    duckRig.updateMatrixWorld(true);
  } else {
    orientDuckRig(duckRig, duckModel);
    fitDuckToGround(duckRig, 2.1);
    cachedRigTransform = {
      quaternion: duckRig.quaternion.clone(),
      scale: duckRig.scale.clone(),
      position: duckRig.position.clone(),
    };
  }

  duckRig.userData.skinAnchor = computeSkinAnchor(duckRig);

  applyColorsAndDerpy(duckRig, options.colors || {}, options.derpy);
  applySkins(duckRig, options.skins || {});

  return duckRig;
}

export async function createDuckPreview(container, options = {}) {
  if (!container) {
    return null;
  }

  options.colors = options.colors || {};
  options.derpy = Boolean(options.derpy);
  options.skins = options.skins || {};

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#f8fafc");

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  container.innerHTML = "";
  container.append(renderer.domElement);

  const ambient = new THREE.AmbientLight("#ffffff", 0.86);
  const key = new THREE.DirectionalLight("#ffffff", 0.95);
  key.position.set(3, 4, 5);
  const fill = new THREE.DirectionalLight("#ffffff", 0.4);
  fill.position.set(-4, 1.4, -3);
  scene.add(ambient, key, fill);

  const spinPivot = new THREE.Group();
  scene.add(spinPivot);

  const duckRig = await createDuckModel(options);
  spinPivot.add(duckRig);

  spinPivot.rotation.y = 0;
  spinPivot.updateMatrixWorld(true);
  let framingSphere = computeFramingSphere(duckRig);
  spinPivot.rotation.y = 0.68;

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(1.95, 64),
    new THREE.MeshBasicMaterial({ color: "#dbe5ef" }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  scene.add(ground);

  let width = container.clientWidth || 280;
  let height = container.clientHeight || 220;

  function resize() {
    width = container.clientWidth || 280;
    height = container.clientHeight || 220;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    frameCameraToSphere(camera, framingSphere);
  }

  resize();
  window.addEventListener("resize", resize);

  let rafId = 0;
  const speed =
    typeof options.spinSpeed === "number" ? options.spinSpeed : 0.01;

  function draw() {
    spinPivot.rotation.y += speed;
    renderer.render(scene, camera);
    rafId = window.requestAnimationFrame(draw);
  }

  draw();

  return {
    updateColors(nextColors) {
      options.colors = nextColors || {};
      applyColorsAndDerpy(duckRig, options.colors, options.derpy);
    },
    updateDerpy(derpy) {
      options.derpy = Boolean(derpy);
      applyColorsAndDerpy(duckRig, options.colors, options.derpy);
    },
    updateSkins(nextSkins) {
      options.skins = nextSkins || {};
      applySkins(duckRig, options.skins);

      const rotation = spinPivot.rotation.y;
      spinPivot.rotation.y = 0;
      spinPivot.updateMatrixWorld(true);
      framingSphere = computeFramingSphere(duckRig);
      spinPivot.rotation.y = rotation;
      frameCameraToSphere(camera, framingSphere);
    },
    dispose() {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }

      window.removeEventListener("resize", resize);

      disposeDuckRig(duckRig);

      ground.geometry.dispose();
      ground.material.dispose();
      renderer.dispose();

      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}

export {
  createDuckModel,
  disposeDuckRig,
  computeFramingSphere,
  frameCameraToSphere,
};
