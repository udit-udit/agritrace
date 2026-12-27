import { useEffect, useRef } from "react";
import * as THREE from "three";

/* A white spiral staircase on the right of the page. It comes out from under the green opening and is
   as long as the page below it, so its round base only comes into view at the very bottom.
   Scrolling topples a square bale down it: it tips over the edge of its step, drops, and lands on the next.
   Only the part near the window is drawn. The picture is fixed to the page, so the browser itself scrolls it. */

const WIDE = 2.6; // how much of the scene fits across the pole
const RISE = 0.9; // about the height of a step; it changes a little so the stairs end exactly at the bottom of the page
const ROUND = 7; // steps in one round
const TURN = (Math.PI * 2) / ROUND;
const THICK = 0.24;
const BALE = 0.56;
const DEEP = 0.68;
const OUT = 0.7; // the bale's distance from the pole
const TILT = 0.38; // the camera looks down a little, to show the tops of the steps
const BASE = 1.05; // the round base the bale comes to rest on
const FOOT = 1.23; // the ring of grass around it
const HIGH = 0.2; // the height of the base
const OVER = 1.3; // from the green down to the first step, room for the bale
const SPARE = 400; // pixels drawn above and below the window, so a quick scroll never shows an empty strip
const EDGE = 14; // pixels from the end of the green opening up to the edge of its hills
const UNDER = 24; // pixels left free under the staircase
const JUMP = 200; // the picture moves along the page this many pixels at a time

const part = (now: number, from: number, to: number) => Math.min(1, Math.max(0, (now - from) / (to - from)));

/** Always the same row of numbers from 0 to 1 that look random, so the stone is the same on every visit. */
function numbers(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

const STRAW = ["#a07f36", "#c9a24e", "#dfb95f", "#efd07c", "#f8e09a", "#fdf0c0"]; // from deep in the bale to the sunlit stalks
/** The side of a bale: stalks pressed flat in layers, or with cut the short ends of stalks sliced through. */
function strawTexture(cut: boolean) {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const pen = canvas.getContext("2d")!;
  const next = numbers(cut ? 31 : 13);
  pen.fillStyle = "#6f5626";
  pen.fillRect(0, 0, size, size);
  pen.lineCap = "round";
  const count = cut ? 2600 : 1900;
  for (let n = 0; n < count; n++) {
    const [x, y] = [next() * size, next() * size];
    const long = cut ? 3 + next() * 9 : 18 + next() * 60;
    const lean = cut ? next() * Math.PI : (next() - 0.5) * (next() < 0.15 ? 1.7 : 0.45); // most lie flat, a few cross over
    const [dx, dy] = [Math.cos(lean) * long, Math.sin(lean) * long];
    const wide = cut ? 2.2 + next() * 2 : 1.6 + next() * 2;
    const line = (down: number, colour: string, width: number) => {
      pen.strokeStyle = colour;
      pen.lineWidth = width;
      pen.beginPath();
      pen.moveTo(x, y + down);
      pen.lineTo(x + dx, y + dy + down);
      pen.stroke();
    };
    line(1.6, "#4a381866", wide + 0.8); // the shadow each stalk throws on the ones below
    // later stalks lie on top and catch more light
    line(0, STRAW[Math.min(5, Math.floor((n / count) * 3.2 + next() * 2.8))], wide);
  }
  if (!cut) {
    // the straw is drawn in where the twine is
    for (const x of [0.25, 0.75]) {
      const shade = pen.createLinearGradient(x * size - 16, 0, x * size + 16, 0);
      shade.addColorStop(0, "#3d2d1000");
      shade.addColorStop(0.5, "#3d2d10b0");
      shade.addColorStop(1, "#3d2d1000");
      pen.fillStyle = shade;
      pen.fillRect(x * size - 16, 0, 32, size);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** A square bale: a block with soft, uneven sides, two loops of twine, and loose stalks all over it. */
function makeBale() {
  const [side, cut] = [strawTexture(false), strawTexture(true)];
  const face = new THREE.MeshStandardMaterial({ map: side, bumpMap: side, bumpScale: 2.5, roughness: 1 });
  const ends = new THREE.MeshStandardMaterial({ map: cut, bumpMap: cut, bumpScale: 2.5, roughness: 1 });
  const shape = new THREE.BoxGeometry(BALE, BALE, DEEP, 10, 10, 12);
  const spots = shape.attributes.position;
  const spot = new THREE.Vector3();
  for (let n = 0; n < spots.count; n++) {
    spot.fromBufferAttribute(spots, n);
    const [x, y, z] = [(spot.x / BALE) * 2, (spot.y / BALE) * 2, (spot.z / DEEP) * 2];
    // corners worn round, sides not quite flat, and a waist under each loop of twine
    const worn = 1 - 0.05 * (Math.abs(x * y) ** 6 + Math.abs(y * z) ** 6 + Math.abs(x * z) ** 6);
    const uneven = 1 + 0.018 * Math.sin(x * 5 + z * 7) * Math.cos(y * 6 + z * 3);
    const tied = 1 - 0.035 * Math.exp(-(((Math.abs(x) - 0.5) / 0.09) ** 2));
    spot.set(spot.x * worn * uneven, spot.y * worn * uneven * tied, spot.z * worn * uneven * tied);
    spots.setXYZ(n, spot.x, spot.y, spot.z);
  }
  shape.computeVertexNormals();
  const bale = new THREE.Mesh(shape, [ends, ends, face, face, face, face]);
  bale.castShadow = bale.receiveShadow = true;

  const cord = new THREE.MeshStandardMaterial({ color: "#7a5a2b", roughness: 0.9 });
  const strand = new THREE.CylinderGeometry(0.0085, 0.0085, 1, 6);
  for (const x of [-BALE / 4, BALE / 4]) {
    for (const way of [-1, 1]) {
      const along = new THREE.Mesh(strand, cord);
      along.scale.y = DEEP * 0.97;
      along.rotation.x = Math.PI / 2;
      along.position.set(x, (way * BALE * 0.985) / 2, 0);
      const down = new THREE.Mesh(strand, cord);
      down.scale.y = BALE * 0.97;
      down.position.set(x, 0, (way * DEEP * 0.985) / 2);
      bale.add(along, down);
    }
  }

  const stalk = new THREE.CylinderGeometry(0.0035, 0.005, 1, 4).translate(0, 0.5, 0);
  const dry = new THREE.MeshStandardMaterial({ roughness: 1 });
  const loose = new THREE.InstancedMesh(stalk, dry, 620);
  const [one, colour, next] = [new THREE.Object3D(), new THREE.Color(), numbers(5)];
  const half = [BALE / 2, BALE / 2, DEEP / 2];
  const up = new THREE.Vector3(0, 1, 0);
  for (let n = 0; n < 620; n++) {
    const axis = n % 3;
    const way = next() < 0.5 ? -1 : 1;
    const at = half.map((most, k) => (k === axis ? way * most * 0.97 : (next() * 2 - 1) * most * 0.98));
    // nearly flat against the side, with the odd one standing out
    const lean = [0, 1, 2].map((k) => (k === axis ? way * (0.08 + next() ** 4 * 1.1) : next() * 2 - 1));
    if (axis !== 0) lean[0] *= 2.5; // most still lie the way they were pressed
    one.position.fromArray(at);
    one.quaternion.setFromUnitVectors(up, spot.fromArray(lean).normalize());
    one.scale.set(1, 0.05 + next() * 0.1, 1);
    one.updateMatrix();
    loose.setMatrixAt(n, one.matrix);
    loose.setColorAt(n, colour.set(STRAW[1 + Math.floor(next() * 5)]));
  }
  loose.frustumCulled = false;
  loose.receiveShadow = true;
  bale.add(loose);
  const free = () => {
    loose.dispose();
    for (const thing of [side, cut, face, ends, shape, cord, strand, stalk, dry]) thing.dispose();
  };
  return { bale, free };
}

/** Pale quartz in large square pixels, our own drawing. Fluted has the upright grooves of a pillar. */
function quartz(fluted: boolean) {
  const size = 16;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const pen = canvas.getContext("2d")!;
  const next = numbers(fluted ? 77 : 2026);
  const tones = ["#faf8f5", "#f4f1ec", "#eeeae4", "#e3ddd5"];
  const dot = (x: number, y: number, wide: number, tone: string) => {
    pen.fillStyle = tone;
    pen.fillRect(x, y, wide, 1);
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) dot(x, y, 1, tones[next() < 0.55 ? 1 : next() < 0.6 ? 0 : 2]);
  if (fluted) {
    for (let x = 0; x < size; x += 4) for (let y = 0; y < size; y++) (dot(x, y, 1, tones[3]), dot(x + 1, y, 1, next() < 0.8 ? tones[0] : tones[1]));
  } else {
    // a few darker and lighter flecks, and no joints between the blocks
    for (let n = 0; n < 11; n++) dot(Math.floor(next() * 13), Math.floor(next() * size), 2 + Math.floor(next() * 3), tones[n % 3 ? 3 : 0]);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter; // keep the pixels square
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

/** Earth and moss seen between the blades. */
function soil() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = "#5c6f35";
  pen.fillRect(0, 0, 128, 128);
  const next = numbers(9);
  for (let n = 0; n < 2600; n++) {
    pen.fillStyle = ["#4b5d2a", "#6d8040", "#75653f", "#566a31"][n % 4];
    pen.fillRect(next() * 128, next() * 128, 1 + next() * 2, 1 + next() * 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** One thin blade that narrows and bends over, dark at the root and light at the tip. */
function bladeShape() {
  const parts = 4;
  const [spots, tints, faces]: [number[], number[], number[]] = [[], [], []];
  for (let n = 0; n <= parts; n++) {
    const up = n / parts;
    const wide = 0.011 * (1 - up ** 1.6) + 0.0008;
    const [y, z] = [0.2 * (up - 0.18 * up * up), 0.1 * up * up];
    spots.push(-wide, y, z, wide, y, z);
    const light = 0.4 + 0.65 * up;
    tints.push(light, light, light * 0.85, light, light, light * 0.85);
    if (n < parts) faces.push(n * 2, n * 2 + 1, n * 2 + 2, n * 2 + 1, n * 2 + 3, n * 2 + 2, n * 2 + 2, n * 2 + 1, n * 2, n * 2 + 2, n * 2 + 3, n * 2 + 1); // both sides
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute("position", new THREE.Float32BufferAttribute(spots, 3));
  shape.setAttribute("color", new THREE.Float32BufferAttribute(tints, 3));
  // lit as the lawn is, from above, so thousands of blades do not glitter
  shape.setAttribute("normal", new THREE.Float32BufferAttribute(spots.map((_, n) => (n % 3 === 1 ? 1 : 0)), 3));
  shape.setIndex(faces);
  return shape;
}

/** One step: a slice of a ring, flat on top at height 0, with its middle facing the viewer. */
function stepShape() {
  const slice = new THREE.Shape();
  const half = TURN / 2 + 0.015;
  slice.absarc(0, 0, 1.22, Math.PI / 2 - half, Math.PI / 2 + half, false);
  slice.absarc(0, 0, 0.1, Math.PI / 2 + half, Math.PI / 2 - half, true);
  return new THREE.ExtrudeGeometry(slice, { depth: THICK, bevelEnabled: false, curveSegments: 6 }).rotateX(Math.PI / 2);
}

const GREENS = ["#8fb54c", "#7aa544", "#a5c263", "#6b963c", "#98b552", "#c2bd78"]; // the last is a dry blade
/** A lawn of single blades, each with its own height, lean and green. */
function grass(blade: THREE.BufferGeometry, material: THREE.Material, count: number, radius: number, free: (x: number, z: number) => boolean) {
  const all = new THREE.InstancedMesh(blade, material, count);
  const [one, colour] = [new THREE.Object3D(), new THREE.Color()];
  const next = numbers(count);
  let used = 0;
  for (let n = 0; n < count; n++) {
    const far = radius * Math.sqrt(next());
    const way = next() * Math.PI * 2;
    const [x, z] = [far * Math.cos(way), far * Math.sin(way)];
    if (!free(x, z)) continue;
    const tuft = 0.75 + 0.25 * Math.sin(x * 9 + 1) * Math.cos(z * 8); // longer in some places than in others
    one.position.set(x, 0, z);
    one.rotation.set((next() - 0.5) * 0.7, next() * Math.PI * 2, (next() - 0.5) * 0.5);
    one.scale.set(0.8 + next() * 0.6, tuft * (0.5 + next() * 0.75), 0.5 + next());
    one.updateMatrix();
    all.setMatrixAt(used, one.matrix);
    all.setColorAt(used++, colour.set(GREENS[Math.floor(next() ** 1.3 * GREENS.length)]).multiplyScalar(0.85 + next() * 0.4));
  }
  all.count = used;
  all.frustumCulled = false;
  all.receiveShadow = true;
  return all;
}

export default function Stairs() {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const holder = box.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      return; // no 3D here: a plain strip stays
    }
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    holder.append(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera();
    scene.add(new THREE.HemisphereLight("#ffffff", "#8b8d88", 1.75));
    const sun = new THREE.DirectionalLight("#fffaf0", 2.3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(512, 2048);
    sun.shadow.normalBias = 0.02;
    sun.shadow.intensity = 0.75;
    scene.add(sun, sun.target);
    renderer.shadowMap.enabled = true;

    const stone = quartz(false);
    stone.offset.set(0.5, 0.3);
    stone.repeat.setScalar(1 / 0.62); // the steps are measured in the scene's units, so one block is 0.62 wide
    const white = new THREE.MeshStandardMaterial({ map: stone, roughness: 0.75 });
    const flutes = quartz(true);
    const pillar = new THREE.MeshStandardMaterial({ map: flutes, roughness: 0.75 });
    const rim = quartz(false);
    rim.repeat.set(10, 0.3);
    const edge = new THREE.MeshStandardMaterial({ map: rim, roughness: 0.75 });
    const wall = quartz(false);
    wall.repeat.set(11, HIGH / 0.62);
    wall.offset.y = 0.3;
    const drum = new THREE.MeshStandardMaterial({ map: wall, roughness: 0.75 });
    const floor = quartz(false);
    floor.repeat.setScalar((2 * BASE) / 0.62);
    const paving = new THREE.MeshStandardMaterial({ map: floor, roughness: 0.75 });
    const earth = soil();
    const step = stepShape();
    const post = new THREE.CylinderGeometry(0.17, 0.17, 1, 24);
    const round = new THREE.CylinderGeometry(1, 1, 1, 56);
    const turf = new THREE.MeshStandardMaterial({ map: earth, roughness: 1 });
    const blade = bladeShape();
    const blades = new THREE.MeshLambertMaterial({ vertexColors: true });
    /** A plain quartz disc with a lawn on top. Its grass starts at height 0. */
    const lawn = (radius: number, count: number, free: (x: number, z: number) => boolean = () => true) => {
      const group = new THREE.Group();
      const slab = new THREE.Mesh(round, edge);
      slab.scale.set(radius, 0.14, radius);
      slab.position.y = -0.1;
      const top = new THREE.Mesh(round, turf);
      top.scale.set(radius * 0.985, 0.05, radius * 0.985);
      top.position.y = -0.025;
      const growing = grass(blade, blades, count, radius * 0.95, free);
      made.push(growing);
      slab.castShadow = slab.receiveShadow = top.receiveShadow = true;
      group.add(slab, top, growing);
      return group;
    };

    const { bale, free } = makeBale();
    const tower = new THREE.Group(); // its height 0 is the first step
    const carried = new THREE.Group(); // the bale, standing on the stairs
    carried.add(bale);
    scene.add(tower);
    tower.position.y = -OVER;
    const made: THREE.InstancedMesh[] = []; // to be freed at the end
    const foot = lawn(FOOT, 7000, (x, z) => Math.hypot(x, z) > BASE + 0.015);
    const base = new THREE.Mesh(round, [drum, paving, paving]);
    base.scale.set(BASE, HIGH, BASE);
    const pole = new THREE.Mesh(post, pillar);
    const collar = new THREE.Mesh(round, pillar); // where the pole meets the base
    collar.scale.set(0.3, 0.1, 0.3);
    for (const one of [base, pole, collar]) one.castShadow = one.receiveShadow = true;
    tower.add(foot, base, pole, collar, carried);
    camera.position.set(0, 30 * Math.sin(TILT), 30 * Math.cos(TILT));
    camera.rotation.set(-TILT, 0, 0);

    let treads: THREE.InstancedMesh | undefined;
    let steps = 0;
    let rise = RISE;
    let length = 0; // of the staircase on the page, in pixels
    /** As many steps as the page is long, in whole rounds, so the bale starts and ends at the front. */
    const build = (scale: number) => {
      const below = (HIGH + 0.17) * Math.cos(TILT) + FOOT * Math.sin(TILT); // from the last step down to the edge of the grass
      const drop = (length / scale - below) / Math.cos(TILT) - OVER;
      steps = ROUND * Math.max(1, Math.round(drop / RISE / ROUND));
      rise = drop / steps;
      if (treads) {
        tower.remove(treads);
        treads.dispose();
      }
      treads = new THREE.InstancedMesh(step, white, steps);
      treads.frustumCulled = false;
      treads.castShadow = treads.receiveShadow = true;
      const place = new THREE.Matrix4();
      for (let k = 0; k < steps; k++) treads.setMatrixAt(k, place.makeRotationY(k * TURN).setPosition(0, -k * rise, 0));
      tower.add(treads);
      const end = -steps * rise; // the top of the base, where the last fall ends
      pole.scale.y = OVER + 1 - end; // its top is behind the green
      pole.position.y = end + pole.scale.y / 2;
      flutes.repeat.set(2, pole.scale.y / 0.62);
      foot.position.y = end - HIGH;
      base.position.y = end - HIGH / 2;
      collar.position.y = end + 0.05;
    };

    /** The green covers the top of the pole: the picture is cut along the edge of the front hill. */
    const cover = () => {
      const hill = document.querySelector<SVGPathElement>(".hills path:last-child");
      const drawn = hill?.ownerSVGElement?.getBoundingClientRect();
      if (!hill || !drawn) return;
      const { left, top: above } = holder.getBoundingClientRect();
      const edge: string[] = [];
      for (let along = 1000, x = 0; x < 1440 && along < 2000; along += 10) {
        const point = hill.getPointAtLength(along); // the hills are drawn 1440 wide and 120 high, then stretched
        x = point.x;
        edge.push(`${drawn.left + (x / 1440) * drawn.width - left}px ${drawn.top + (point.y / 120) * drawn.height - above}px`);
      }
      holder.style.clipPath = `polygon(${edge.join()}, 100% 100%, 0 100%)`;
    };

    let wide = 0;
    let tall = 0;
    let across = 0;
    let from = NaN; // where on the page the picture and the staircase begin, in pixels
    let top = NaN;
    /** Fits the staircase to the page and the picture to the window. False if there is no place for it. */
    const fit = () => {
      const opening = document.querySelector(".hero");
      const page = document.querySelector("main");
      const scrolled = window.scrollY;
      // main rises a little as a tab opens; its offsetTop leaves that out
      const start = opening && page ? page.offsetTop + opening.getBoundingClientRect().bottom - page.getBoundingClientRect().top - EDGE : 0;
      const end = page ? page.offsetTop + page.offsetHeight - UNDER : 0;
      if (!start || end - start < 400) {
        holder.style.height = "0";
        length = 0;
        return false;
      }
      const scale = holder.clientWidth / WIDE; // pixels to one unit of the scene
      const height = window.innerHeight + 2 * SPARE;
      const resized = holder.clientWidth !== wide || height !== tall || window.innerWidth !== across;
      if (resized) {
        wide = holder.clientWidth;
        tall = height;
        across = window.innerWidth;
        renderer.setSize(wide, tall);
      }
      const longer = resized || Math.abs(end - start - length) > 0.5;
      if (longer) {
        length = end - start;
        build(scale);
      }
      const place = Math.round((scrolled - SPARE) / JUMP) * JUMP;
      if (longer || place !== from || start !== top) {
        from = place;
        top = start;
        holder.style.height = `${end + UNDER}px`; // cuts the picture off there, so it never makes the page longer
        renderer.domElement.style.transform = `translateY(${from}px)`;
        const high = (top - from) / scale;
        cover();
        Object.assign(camera, { left: -WIDE / 2, right: WIDE / 2, top: high, bottom: high - tall / scale, near: 0.1, far: 500 });
        camera.updateProjectionMatrix();
        // the sun covers the part in the picture
        const middle = (high - tall / scale / 2) / Math.cos(TILT);
        sun.target.position.set(0, middle, 0);
        sun.position.set(-8, middle + 11, 10);
        const reach = tall / scale / 2 + 1.5;
        Object.assign(sun.shadow.camera, { left: -1.9, right: 1.9, top: reach, bottom: -reach, near: 0.1, far: 40 });
        sun.shadow.camera.updateProjectionMatrix();
      }
      return true;
    };

    /** How many steps down the bale is. It waits on the top step until that reaches the middle of the window, stays
        about there while the stairs go by, and sinks to the base as the page ends. */
    const place = () => {
      const scale = wide / WIDE;
      const room = document.documentElement.scrollHeight - window.innerHeight;
      const first = top + ((OVER - BALE / 2) * Math.cos(TILT) + OUT * Math.sin(TILT)) * scale; // the bale on the top step
      const run = steps * rise * Math.cos(TILT) * scale; // from there to the base
      // a page hardly longer than the window ends too soon for that, so there the bale leaves a little earlier
      const wait = Math.min(Math.max(0, first - window.innerHeight / 2), room * 0.6);
      if (window.scrollY <= wait) return 0;
      const share = Math.min(1, (window.scrollY - wait) / (room - wait));
      const gone = (room - wait) * share + (run - room + wait) * share ** 3;
      return Math.min(1, Math.max(0, gone / run)) * steps;
    };

    /** The bale at a point on its way down: 2.5 is halfway through the fall from the second step to the third. */
    const draw = (at: number) => {
      const from = Math.floor(at);
      const now = at - from;
      const half = BALE / 2;
      // It tips over its lower front edge, slowly at first and then faster, as anything does that falls over.
      const tip = (Math.PI / 2) * part(now, 0.04, 0.56) ** 2.2;
      // Past the point of no return it also drops to the next step, and bounces twice.
      const dropped = part(now, 0.44, 0.7) ** 2;
      const bounce = 0.13 * Math.sin(part(now, 0.7, 0.88) * Math.PI) + 0.035 * Math.sin(part(now, 0.88, 1) * Math.PI);
      const rock = 0.13 * Math.sin(part(now, 0.7, 0.88) * Math.PI);
      const swing = tip - Math.PI / 4; // the middle of the bale goes round that edge
      const along = Math.SQRT1_2 * Math.sin(swing) + 0.5; // 0 on this step, 1 on the next
      carried.rotation.y = (from + along) * TURN;
      const under = -(from + dropped) * rise;
      bale.position.set(0, under + half * Math.SQRT2 * Math.cos(swing) + bounce, OUT);
      bale.rotation.z = -from * (Math.PI / 2) - tip + rock;
      renderer.render(scene, camera);
    };

    let aside = 0; // how far the bale is from the exact place of the scroll bar, to finish a fall once scrolling stops
    let before = 0;
    let moved = 0; // when the page last moved
    let seen = -1;
    let waiting = 0;
    const frame = (time: number) => {
      waiting = 0;
      if (!fit()) return;
      const exact = place();
      if (exact !== seen) moved = time;
      seen = exact;
      const passed = Math.min(50, before ? time - before : 16);
      before = time;
      const stopped = calm || time - moved > 70;
      const goal = stopped ? Math.round(exact) - exact : 0;
      const pace = passed / (stopped ? 200 : 60); // steps in this picture
      aside = calm || Math.abs(goal - aside) <= pace ? goal : aside + Math.sign(goal - aside) * pace;
      draw(Math.min(steps, Math.max(0, exact + aside)));
      // Nothing is drawn once the bale lies still.
      if (stopped && aside === goal) before = 0;
      else waiting = requestAnimationFrame(frame);
    };
    const ask = () => {
      waiting ||= requestAnimationFrame(frame);
    };
    const longer = new ResizeObserver(ask); // the page grew or shrank, or another tab was opened
    longer.observe(document.body);
    window.addEventListener("resize", ask);
    window.addEventListener("hashchange", ask);
    window.addEventListener("scroll", ask, { passive: true });
    return () => {
      window.removeEventListener("scroll", ask);
      window.removeEventListener("resize", ask);
      window.removeEventListener("hashchange", ask);
      longer.disconnect();
      cancelAnimationFrame(waiting);
      treads?.dispose();
      made.forEach((one) => one.dispose());
      for (const thing of [stone, white, flutes, pillar, rim, edge, wall, drum, floor, paving, earth, step, post, round, turf, blade, blades]) thing.dispose();
      free();
      sun.shadow.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, []);
  return <div ref={box} className="stairs" />;
}
