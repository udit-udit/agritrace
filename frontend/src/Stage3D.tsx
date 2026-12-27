import { useEffect, useRef } from "react";
import * as THREE from "three";
import { type Live, type SceneName, SIZES } from "./sceneSizes";

/* Every 3D scene on the site. Each one is drawn from the page's own figures; nothing here is only decoration except the menu. */

type Paint = (live: Live, seconds: number, still: boolean) => void;
const SEED = 2.39996; // the angle between sunflower seeds: spreads any number of things evenly over a circle

/** A small picture drawn once and used as a surface. */
function picture(size: number, draw: (pen: CanvasRenderingContext2D, size: number) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  draw(canvas.getContext("2d")!, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
const spiral = () =>
  picture(128, (pen, size) => {
    pen.fillStyle = "#e3b562";
    pen.fillRect(0, 0, size, size);
    pen.strokeStyle = "#a8742a";
    pen.lineWidth = 3;
    pen.beginPath();
    for (let turn = 0; turn < 44; turn += 0.1) pen.lineTo(size / 2 + turn * 1.45 * Math.cos(turn), size / 2 + turn * 1.45 * Math.sin(turn));
    pen.stroke();
  });
const strands = () =>
  picture(128, (pen, size) => {
    pen.fillStyle = "#d9a441";
    pen.fillRect(0, 0, size, size);
    for (let n = 0; n < 260; n++) {
      pen.strokeStyle = ["#c08a30", "#eec679", "#b27c28"][n % 3];
      const [x, y] = [(n * 47) % size, (n * 83) % size];
      pen.beginPath();
      pen.moveTo(x, y);
      pen.lineTo(x + 14, y + ((n % 5) - 2));
      pen.stroke();
    }
  });
const cropRows = () =>
  picture(256, (pen, size) => {
    pen.fillStyle = "#4f8f6b";
    pen.fillRect(0, 0, size, size);
    for (let x = 0; x < size; x += 16) {
      pen.fillStyle = x % 32 ? "#437f5e" : "#5d9d78";
      pen.fillRect(x, 0, 9, size);
    }
  });
/** A field with a ring road around it, for the trucks. */
const ringRoad = () =>
  picture(512, (pen, size) => {
    pen.fillStyle = "#4f8f6b";
    pen.fillRect(0, 0, size, size);
    pen.strokeStyle = "#33453e";
    pen.lineWidth = 92;
    pen.beginPath();
    pen.arc(size / 2, size / 2, 178, 0, 7);
    pen.stroke();
    pen.strokeStyle = "#e9efe9";
    pen.lineWidth = 5;
    pen.setLineDash([26, 30]);
    pen.stroke();
  });

/** Shapes and materials shared by the scenes. Everything made with keep() is freed when the scene goes. */
function makeKit(root: THREE.Scene) {
  const used: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(thing: T) => {
    used.push(thing);
    return thing;
  };
  const paints = new Map<string, THREE.MeshStandardMaterial>();
  const paint = (color: string) => {
    if (!paints.has(color)) paints.set(color, keep(new THREE.MeshStandardMaterial({ color, roughness: 0.85 })));
    return paints.get(color)!;
  };
  const mesh = (shape: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0) => {
    const made = new THREE.Mesh(shape, material);
    made.position.set(x, y, z);
    made.castShadow = made.receiveShadow = true;
    return made;
  };
  const box = (w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0) => mesh(keep(new THREE.BoxGeometry(w, h, d)), paint(color), x, y, z);
  const ball = keep(new THREE.SphereGeometry(1, 20, 14));
  const roll = keep(new THREE.CylinderGeometry(0.2, 0.2, 0.36, 28));
  const end = keep(new THREE.MeshStandardMaterial({ map: keep(spiral()), roughness: 1 }));
  const straw = keep(new THREE.MeshStandardMaterial({ map: keep(strands()), roughness: 1 }));
  const bale = (size = 1) => {
    const made = mesh(roll, [straw, end, end]);
    made.rotation.set(0, 0, Math.PI / 2, "YXZ");
    made.scale.setScalar(size);
    return made;
  };
  const wheelShape = keep(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 18).rotateX(Math.PI / 2));

  /** A round piece of land with the given top. */
  const land = (radius: number, top: THREE.Texture, side = "#7a4a12") => {
    const surface = keep(new THREE.MeshStandardMaterial({ map: top, roughness: 1 }));
    const made = mesh(keep(new THREE.CylinderGeometry(radius, radius * 0.8, 0.5, 64)), [paint(side), surface, paint(side)], 0, -0.25);
    made.castShadow = false;
    return made;
  };

  /** A truck facing +x, with wheels that can turn and bales that can be shown. */
  const truck = (colour: string) => {
    const group = new THREE.Group();
    group.add(box(0.72, 0.07, 0.42, colour, -0.14, 0.2), box(0.72, 0.13, 0.03, colour, -0.14, 0.29, 0.2), box(0.72, 0.13, 0.03, colour, -0.14, 0.29, -0.2));
    group.add(box(0.28, 0.36, 0.42, colour, 0.4, 0.33), box(0.1, 0.16, 0.36, "#dcefe7", 0.5, 0.4), box(0.05, 0.05, 0.32, "#f0c987", 0.545, 0.2));
    const wheels = [-0.36, 0.34].flatMap((x) => [0.23, -0.23].map((z) => mesh(wheelShape, paint("#0a211b"), x, 0.12, z)));
    const load = [-0.36, 0.02].map((x) => {
      const made = bale(0.85);
      made.position.set(x, 0.4, 0);
      made.rotation.y = Math.PI / 2;
      return made;
    });
    group.add(...wheels, ...load);
    return { group, wheels, load };
  };

  /** Puffs that rise and fade: smoke from a broken engine, steam from a plant. */
  const puffs = (count: number, color: string) => {
    const group = new THREE.Group();
    const all = Array.from({ length: count }, () => {
      const made = new THREE.Mesh(ball, keep(new THREE.MeshStandardMaterial({ color, transparent: true, depthWrite: false, roughness: 1 })));
      group.add(made);
      return made;
    });
    const move = (seconds: number, size: number, height: number) =>
      all.forEach((puff, n) => {
        const part = (seconds * 0.35 + n / count) % 1;
        puff.position.set(Math.sin(n * 5 + part * 3) * 0.12 * part, part * height, 0);
        puff.scale.setScalar(size * (0.4 + part));
        puff.material.opacity = 0.75 * (1 - part);
      });
    return { group, move };
  };
  root.add(new THREE.HemisphereLight("#eaf6ef", "#3a2a12", 1.7));
  return { keep, paint, mesh, box, ball, bale, land, truck, puffs, straw, free: () => used.forEach((thing) => thing.dispose()) };
}
type Kit = ReturnType<typeof makeKit>;
type Build = (root: THREE.Group, kit: Kit, live: Live) => Paint;

const column = (n: number, of: number, gap: number) => (n - (of - 1) / 2) * gap;
/** Move a value part of the way to where it should be, for a smooth stop. */
const near = (from: number, to: number, still: boolean, speed = 0.12) => (still ? to : from + (to - from) * speed);
/** Height of something dropped from above, with one small bounce. 1 is the start, 0 is at rest. */
const drop = (age: number) => {
  const fall = Math.min(1, Math.max(0, age / 0.7));
  return fall < 0.7 ? 1 - (fall / 0.7) ** 2 : 0.12 * Math.sin(((fall - 0.7) / 0.3) * Math.PI);
};
/** The chosen column stands a little higher, the one under the pointer higher still. */
const raised = (live: Live, n: number) => (live.pointed === n ? 0.3 : live.chosen === n ? 0.16 : 0);

/** Scatter bales on a round field. */
function scatter(kit: Kit, field: THREE.Group, count: number, reach = 1.2) {
  const whole = Math.ceil(count - 0.05);
  return Array.from({ length: whole }, (_, k) => {
    const size = k < whole - 1 || whole - count < 0.05 ? 1 : Math.max(0.55, Math.cbrt(count - (whole - 1)));
    const bale = kit.bale(size);
    const far = whole === 1 ? 0 : reach * Math.sqrt((k + 0.5) / whole);
    bale.rotation.y = k * 1.9;
    bale.position.set(far * Math.cos(k * SEED), 0.2 * size, far * Math.sin(k * SEED));
    field.add(bale);
    return { bale, rest: 0.2 * size };
  });
}

const fields =
  (storm: boolean): Build =>
  (root, kit, { bales = [] }) => {
    const top = kit.keep(cropRows());
    const all = bales.map((count, n) => {
      const field = new THREE.Group();
      field.position.x = column(n, bales.length, SIZES.fields.gap);
      const turning = new THREE.Group();
      turning.add(kit.land(1.5, top));
      const dropped = scatter(kit, turning, count);
      field.add(turning);
      root.add(field);
      if (!storm) return { field, turning, dropped };
      const cloud = new THREE.Group();
      for (const [x, y, z, size] of [[-0.6, 0, 0, 0.42], [0, 0.16, 0, 0.58], [0.62, 0.02, 0, 0.45], [0.15, -0.05, 0.3, 0.42]])
        cloud.add(Object.assign(kit.mesh(kit.ball, kit.paint("#7d938a"), x, y, z), { castShadow: false })).children.at(-1)!.scale.setScalar(size);
      cloud.position.y = 2.35;
      const spots = new Float32Array(70 * 6);
      const rain = new THREE.LineSegments(
        kit.keep(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(spots, 3))),
        kit.keep(new THREE.LineBasicMaterial({ color: "#b9dcee", transparent: true, opacity: 0.75 })),
      );
      rain.frustumCulled = false;
      field.add(cloud, rain);
      return { field, turning, dropped, cloud, rain, spots };
    });
    const lifts = bales.map(() => 0);
    return (live, seconds, still) =>
      all.forEach(({ field, turning, dropped, cloud, rain, spots }, n) => {
        lifts[n] = near(lifts[n], raised(live, n), still);
        field.position.y = lifts[n] + (still ? 0 : Math.sin(seconds * 1.1 + n * 1.7) * 0.05);
        turning.rotation.y = still ? 0.4 : seconds / 9;
        dropped.forEach(({ bale, rest }, k) => {
          const age = still ? 9 : seconds - 0.25 - k * 0.05;
          bale.visible = age > 0;
          bale.position.y = rest + drop(age) * 3;
        });
        if (!rain) return;
        cloud!.position.x = still ? 0 : Math.sin(seconds * 0.5 + n) * 0.15;
        for (let k = 0; k < 70; k++) {
          const far = 1.15 * Math.sqrt((k + 0.5) / 70);
          const y = 2.1 - (((still ? 0 : seconds * 1.9) + k * 0.37) % 2.1);
          spots!.set([far * Math.cos(k * SEED), y, far * Math.sin(k * SEED), far * Math.cos(k * SEED), y + 0.16, far * Math.sin(k * SEED)], k * 6);
        }
        rain.geometry.attributes.position.needsUpdate = true;
      });
  };

/** A week of fields, each under its own sky, with the bales the rain would find outside. */
const sky: Build = (root, kit, { weather = [], bales = [], roofs = [] }) => {
  const top = kit.keep(cropRows());
  const ray = kit.keep(new THREE.ConeGeometry(0.06, 0.2, 8).translate(0, 0.5, 0));
  const glow = kit.keep(new THREE.MeshStandardMaterial({ color: "#f0b84a", emissive: "#d98f1f", emissiveIntensity: 0.55, roughness: 0.6 }));
  const water = kit.keep(new THREE.LineBasicMaterial({ color: "#a9d6ee", transparent: true, opacity: 0.85 }));
  const all = weather.map((kind, n) => {
    const stand = new THREE.Group();
    stand.position.x = column(n, weather.length, SIZES.sky.gap);
    const turning = new THREE.Group();
    turning.add(kit.land(1.15, top));
    const dropped = scatter(kit, turning, bales[n] ?? 0, 0.85);
    stand.add(turning);
    if (roofs[n]) {
      // a small barn: this farmer's straw has a dry place
      stand.add(kit.mesh(kit.keep(new THREE.CylinderGeometry(0.42, 0.42, 0.75, 24, 1, true, -Math.PI / 2, Math.PI)), kit.keep(new THREE.MeshStandardMaterial({ color: "#e8b56a", roughness: 0.7, side: THREE.DoubleSide })), 0, 0.02, 0.1));
      stand.children.at(-1)!.rotation.set(0, 0.5, Math.PI / 2, "YXZ");
    }
    const sun = new THREE.Group();
    if (kind === "sun" || kind === "cloud") {
      sun.add(Object.assign(kit.mesh(kit.ball, glow), { castShadow: false }));
      sun.children[0].scale.setScalar(kind === "sun" ? 0.36 : 0.28);
      for (let k = 0; k < 10; k++) {
        const one = kit.mesh(ray, glow);
        one.castShadow = false;
        one.rotation.z = (k * Math.PI) / 5;
        sun.add(one);
      }
      sun.position.set(kind === "sun" ? 0 : 0.42, kind === "sun" ? 1.95 : 2.2, -0.2);
    }
    const cloud = new THREE.Group();
    if (kind !== "sun") {
      const colour = { cloud: "#d5e0db", rain: "#8fa39b", storm: "#53645e" }[kind];
      const size = { cloud: 0.7, rain: 0.85, storm: 1.1 }[kind];
      for (const [x, y, z, big] of [[-0.42, 0, 0, 0.32], [0, 0.12, 0, 0.42], [0.44, 0, 0, 0.33], [0.1, -0.05, 0.22, 0.3]]) {
        const puff = kit.mesh(kit.ball, kit.paint(colour), x * size, y * size, z);
        puff.castShadow = false;
        puff.scale.setScalar(big * size);
        cloud.add(puff);
      }
      cloud.position.y = 1.95;
    }
    const count = kind === "storm" ? 90 : kind === "rain" ? 34 : 0;
    const lean = kind === "storm" ? 0.14 : 0.03; // a storm drives the rain sideways
    const spots = new Float32Array(count * 6);
    if (count) {
      const rain = new THREE.LineSegments(kit.keep(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(spots, 3))), water);
      rain.frustumCulled = false;
      stand.add(rain);
    }
    const bolt = new THREE.Group();
    if (kind === "storm") {
      for (const [x, y, turn] of [[0.05, 1.45, 0.5], [0.02, 1.2, -0.6], [0.06, 0.95, 0.5]]) {
        const piece = kit.mesh(kit.keep(new THREE.BoxGeometry(0.07, 0.34, 0.05)), glow, x, y, 0.35);
        piece.rotation.z = turn;
        piece.castShadow = false;
        bolt.add(piece);
      }
    }
    stand.add(sun, cloud, bolt);
    root.add(stand);
    return { stand, turning, dropped, sun, cloud, bolt, count, lean, spots, rain: count ? (stand.children.find((one) => one instanceof THREE.LineSegments) as THREE.LineSegments) : undefined, lift: 0 };
  });
  return (live, seconds, still) =>
    all.forEach((item, n) => {
      const own = n * 1.3; // so no two days move together
      item.lift = near(item.lift, raised(live, n), still);
      item.stand.position.y = item.lift + (still ? 0 : Math.sin(seconds * 0.9 + own) * 0.03);
      item.turning.rotation.y = still ? 0.4 : seconds / 10 + own;
      item.dropped.forEach(({ bale, rest }, k) => (bale.position.y = rest + (still ? 0 : drop(seconds - 0.2 - n * 0.1 - k * 0.04) * 1.2)));
      item.sun.rotation.z = still ? 0 : seconds * 0.35 + own;
      item.cloud.position.x = still ? 0 : Math.sin(seconds * 0.5 + own) * 0.16;
      item.bolt.visible = still || (seconds + own) % 5 < 0.5; // one slow flash every five seconds
      if (!item.rain) return;
      const fast = item.lean > 0.1 ? 3.1 : 1.5;
      for (let k = 0; k < item.count; k++) {
        const far = 0.8 * Math.sqrt((k + 0.5) / item.count);
        const y = 1.75 - (((still ? 0 : seconds * fast) + k * 0.37) % 1.75);
        const [x, z] = [far * Math.cos(k * SEED) - y * item.lean, far * Math.sin(k * SEED)];
        item.spots.set([x, y, z, x - 0.14 * item.lean, y + 0.14, z], k * 6);
      }
      item.rain.geometry.attributes.position.needsUpdate = true;
    });
};

/** What more straw earns: a pile of the extra bales beside a stack of the money left after the hire. */
const gains: Build = (root, kit, { bales = [], coins = [] }) => {
  const top = kit.keep(cropRows());
  const coin = kit.keep(new THREE.CylinderGeometry(0.34, 0.34, 0.09, 36));
  const rim = kit.keep(new THREE.MeshStandardMaterial({ color: "#c98a24", roughness: 0.35, metalness: 0.35 }));
  const face = kit.keep(new THREE.MeshStandardMaterial({ color: "#f3c65f", roughness: 0.3, metalness: 0.3 }));
  const lost = kit.paint("#a8483a");
  const all = coins.map((count, n) => {
    const stand = new THREE.Group();
    stand.position.x = column(n, coins.length, SIZES.gains.gap);
    stand.add(kit.land(1.4, top));
    const pile: { bale: THREE.Mesh; rest: number }[] = [];
    // bales stacked as a pyramid: a row on the ground, then shorter rows on top
    let [row, level, at] = [4, 0, 0];
    for (let k = 0; k < Math.ceil((bales[n] ?? 0) - 0.05) && row > 0; k++) {
      const bale = kit.bale(0.95);
      bale.position.set(-0.55 + (level % 2) * 0.02, 0, (at - (row - 1) / 2) * 0.4);
      const rest = 0.19 + level * 0.33;
      stand.add(bale);
      pile.push({ bale, rest });
      if (++at === row) [row, level, at] = [row - 1, level + 1, 0];
    }
    const stack = Array.from({ length: Math.min(18, Math.round(Math.abs(count))) }, (_, k) => {
      const one = kit.mesh(coin, count < 0 ? lost : [rim, face, face], 0.5 + Math.sin(k * 2.1) * 0.03, 0, 0.1 + Math.cos(k * 1.7) * 0.03);
      stand.add(one);
      return { one, rest: 0.05 + k * 0.095 };
    });
    root.add(stand);
    return { stand, pile, stack, lift: 0 };
  });
  return (live, seconds, still) =>
    all.forEach((item, n) => {
      item.lift = near(item.lift, raised(live, n), still);
      item.stand.position.y = item.lift;
      item.stand.rotation.y = still ? 0.25 : 0.25 + Math.sin(seconds * 0.4 + n) * 0.18;
      const age = (k: number) => seconds - 0.3 - n * 0.15 - k * 0.07;
      item.pile.forEach(({ bale, rest }, k) => {
        bale.visible = still || age(k) > 0;
        bale.position.y = rest + (still ? 0 : drop(age(k)) * 2);
      });
      item.stack.forEach(({ one, rest }, k) => {
        one.visible = still || age(k + 6) > 0;
        one.position.y = rest + (still ? 0 : drop(age(k + 6)) * 2);
      });
    });
};

/** Glass silos that fill with straw, each beside a plant with a chimney or a village hut. */
const silos =
  (huts: boolean): Build =>
  (root, kit, { levels = [], marks }) => {
    const TALL = 1.7;
    const top = kit.keep(cropRows());
    const glass = kit.keep(new THREE.MeshStandardMaterial({ color: "#dff3ea", transparent: true, opacity: 0.2, roughness: 0.15, depthWrite: false, side: THREE.DoubleSide }));
    const tube = kit.keep(new THREE.CylinderGeometry(0.5, 0.5, TALL, 40, 1, true));
    const fill = kit.keep(new THREE.CylinderGeometry(0.46, 0.46, 1, 40).translate(0, 0.5, 0));
    const roof = kit.keep(new THREE.ConeGeometry(0.58, 0.34, 40));
    const ring = kit.keep(new THREE.TorusGeometry(0.53, 0.025, 10, 48).rotateX(Math.PI / 2));
    const all = levels.map((_, n) => {
      const stand = new THREE.Group();
      stand.position.x = column(n, levels.length, SIZES.silos.gap);
      stand.add(kit.land(1.2, top));
      const straw = kit.mesh(fill, kit.straw, 0.3, 0.02, 0.15);
      const shell = kit.mesh(tube, glass, 0.3, TALL / 2, 0.15);
      shell.castShadow = false;
      stand.add(straw, shell, kit.mesh(roof, kit.paint("#b9772a"), 0.3, TALL + 0.17, 0.15));
      const mark = marks?.[n];
      if (mark) stand.add(kit.mesh(ring, kit.paint("#ffffff"), 0.3, mark * TALL, 0.15));
      let steam: ReturnType<Kit["puffs"]> | undefined;
      if (huts) {
        for (const [x, z, size] of [[-0.62, 0.1, 1], [-0.45, -0.6, 0.8]]) {
          const hut = new THREE.Group();
          hut.add(kit.box(0.42, 0.3, 0.36, "#f0e3c8", 0, 0.15), kit.mesh(kit.keep(new THREE.ConeGeometry(0.38, 0.28, 4).rotateY(Math.PI / 4)), kit.paint("#7a4a12"), 0, 0.44), kit.box(0.1, 0.18, 0.02, "#7a4a12", 0, 0.09, 0.185));
          hut.position.set(x, 0, z);
          hut.scale.setScalar(size);
          stand.add(hut);
        }
      } else {
        stand.add(kit.box(0.62, 0.5, 0.6, "#dfe9e4", -0.6, 0.25, -0.25), kit.box(0.66, 0.06, 0.64, "#1d5c4d", -0.6, 0.53, -0.25), kit.box(0.14, 0.95, 0.14, "#b9772a", -0.75, 0.75, -0.4));
        for (const x of [-0.78, -0.6, -0.42]) stand.add(kit.box(0.1, 0.12, 0.02, "#12332c", x, 0.3, 0.055));
        steam = kit.puffs(5, "#e6efeb");
        steam.group.position.set(-0.75, 1.25, -0.4);
        stand.add(steam.group);
      }
      root.add(stand);
      return { stand, straw, steam, level: 0, lift: 0 };
    });
    return (live, seconds, still) =>
      all.forEach((item, n) => {
        const wanted = Math.min(1, live.levels?.[n] ?? 0);
        item.level = seconds < 0.3 && !still ? 0 : near(item.level, wanted, still, 0.06);
        item.straw.visible = item.level > 0.004;
        item.straw.scale.y = Math.max(0.001, item.level * TALL);
        item.lift = near(item.lift, raised(live, n), still);
        item.stand.position.y = item.lift + (still ? 0 : Math.sin(seconds + n * 1.7) * 0.03);
        item.stand.rotation.y = still ? 0 : Math.sin(seconds * 0.4 + n) * 0.12;
        if (item.steam) {
          item.steam.group.visible = item.level > 0.02; // a plant with no straw does not run
          item.steam.move(seconds, 0.13, 0.55);
        }
      });
  };

/** Each truck drives round its own ring road, with its loads in the middle. A broken one stands and smokes. */
const trucks: Build = (root, kit, live) => {
  const top = kit.keep(ringRoad());
  const all = (live.trucks ?? []).map((item, n, list) => {
    const stand = new THREE.Group();
    stand.position.x = column(n, list.length, SIZES.trucks.gap);
    stand.add(kit.land(1.5, top, item.broken ? "#8f2a1f" : undefined));
    const truck = kit.truck(item.colour);
    truck.group.scale.setScalar(item.size);
    truck.load.forEach((bale) => (bale.visible = item.loads > 0 && !item.broken));
    stand.add(truck.group);
    const pile = scatter(kit, stand, Math.min(9, item.loads), 0.5);
    const smoke = item.broken ? kit.puffs(7, "#59645f") : undefined;
    if (smoke) truck.group.add(smoke.group);
    smoke?.group.position.set(0.45, 0.5, 0);
    root.add(stand);
    return { stand, truck, pile, smoke, broken: item.broken, lift: 0 };
  });
  return (now, seconds, still) =>
    all.forEach((item, n) => {
      const angle = item.broken || still ? 0.9 : 0.9 + n * 2 - seconds * 0.55;
      item.truck.group.position.set(1.045 * Math.cos(angle), item.broken ? 0 : Math.abs(Math.sin(seconds * 9 + n)) * 0.012, 1.045 * Math.sin(angle));
      item.truck.group.rotation.set(item.broken ? 0.09 : 0, Math.PI / 2 - angle, 0);
      if (!item.broken && !still) item.truck.wheels.forEach((wheel) => (wheel.rotation.z = -seconds * 5));
      item.smoke?.move(seconds, 0.17, 0.95);
      item.pile.forEach(({ bale, rest }, k) => (bale.position.y = rest + (still ? 0 : drop(seconds - 0.2 - k * 0.08) * 2)));
      item.lift = near(item.lift, raised(now, n), still);
      item.stand.position.y = item.lift;
    });
};

/** A tractor and baler for each machine, with one pad for each block of its day. */
const balers: Build = (root, kit, live) => {
  const top = kit.keep(cropRows());
  const pad = kit.keep(new THREE.CylinderGeometry(0.34, 0.34, 0.05, 32));
  const wheel = kit.keep(new THREE.CylinderGeometry(0.26, 0.26, 0.14, 22).rotateX(Math.PI / 2));
  const small = kit.keep(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 20).rotateX(Math.PI / 2));
  const all = (live.blocks ?? []).map((day, n, list) => {
    const stand = new THREE.Group();
    stand.position.x = column(n, list.length, SIZES.balers.gap);
    const ground = kit.land(1.7, top);
    ground.scale.x = 1.65;
    stand.add(ground);
    const machine = new THREE.Group();
    const green = ["#1d5c4d", "#b3541e"][n % 2];
    machine.add(kit.box(0.7, 0.24, 0.34, green, 0.75, 0.42), kit.box(0.36, 0.42, 0.4, "#dcefe7", 0.45, 0.72), kit.box(0.42, 0.05, 0.46, green, 0.45, 0.95), kit.box(0.05, 0.3, 0.05, "#0a211b", 0.95, 0.68, 0.08), kit.box(0.4, 0.05, 0.06, "#0a211b", 0, 0.25));
    const drum = kit.mesh(kit.keep(new THREE.CylinderGeometry(0.42, 0.42, 0.62, 30).rotateX(Math.PI / 2)), kit.paint("#e8b56a"), -0.55, 0.5);
    machine.add(drum, kit.box(0.5, 0.1, 0.66, green, -0.55, 0.12));
    const wheels = [[0.42, 0.26, wheel], [0.98, 0.16, small], [-0.55, 0.16, small]].flatMap(([x, y, shape]) =>
      [0.3, -0.3].map((z) => kit.mesh(shape as THREE.BufferGeometry, kit.paint("#0a211b"), x as number, y as number, z * (x === -0.55 ? 1.25 : 1))),
    );
    machine.add(...wheels);
    machine.position.z = -0.45;
    const tines = kit.box(0.04, 0.86, 0.64, "#a8742a", -0.55, 0.5);
    tines.scale.z = 1.02;
    machine.add(tines);
    stand.add(machine);
    const blocks = day.map((_, k) => {
      const x = -1.35 + k * 0.9;
      const ground = kit.keep(new THREE.MeshStandardMaterial({ roughness: 1 }));
      const spot = kit.mesh(pad, ground, x, 0.02, 0.85);
      const bale = kit.bale(1.15);
      bale.position.set(x, 0.27, 0.85);
      const flag = new THREE.Group();
      flag.add(kit.box(0.04, 0.62, 0.04, "#ffffff", 0, 0.31), kit.box(0.3, 0.2, 0.03, "#f0c987", 0.16, 0.51));
      flag.position.set(x, 0.04, 0.85);
      stand.add(spot, bale, flag);
      return { ground, bale, flag };
    });
    root.add(stand);
    return { stand, machine, tines, wheels, blocks };
  });
  return (now, seconds, still) =>
    all.forEach(({ machine, tines, wheels, blocks, stand }, n) => {
      const day = now.blocks?.[n] ?? [];
      const working = day.some((state) => state !== "free") && !still;
      machine.position.x = working ? Math.sin(seconds * 0.7 + n) * 0.35 : 0;
      machine.position.y = working ? Math.abs(Math.sin(seconds * 11)) * 0.012 : 0;
      if (working) {
        tines.rotation.z = -seconds * 2.4;
        wheels.forEach((one) => (one.rotation.z = -Math.sin(seconds * 0.7 + n) * 1.6));
      }
      stand.position.y = near(stand.position.y, raised(now, n), still);
      blocks.forEach(({ ground, bale, flag }, k) => {
        ground.color.set(day[k] === "own" ? "#b9772a" : day[k] === "booked" ? "#1d5c4d" : "#8fc0a4");
        for (const [thing, shown] of [[bale, day[k] === "booked"], [flag, day[k] === "own"]] as const) {
          thing.scale.setScalar(near(thing.scale.x, shown ? 1.1 : 0.001, still, 0.16));
          thing.visible = thing.scale.x > 0.02;
        }
        bale.rotation.y = still ? 0.6 : seconds * 0.6 + k;
      });
    });
};

/** A hill of bars, one for each tested day, as tall as the extra straw our plan collected. The best days stand in the middle. */
const days: Build = (root, kit, { values = [] }) => {
  const RADIUS = 2.75;
  const wide = (RADIUS / Math.sqrt(values.length || 1)) * 0.78;
  const most = Math.max(...values, 1);
  const bars = new THREE.InstancedMesh(kit.keep(new THREE.CylinderGeometry(wide, wide, 1, 6).translate(0, 0.5, 0)), kit.keep(new THREE.MeshStandardMaterial({ roughness: 0.8, flatShading: true })), values.length);
  bars.castShadow = bars.receiveShadow = true;
  bars.frustumCulled = false;
  const [low, high, lit] = [new THREE.Color("#2f7d64"), new THREE.Color("#f0c26a"), new THREE.Color("#ffffff")];
  const spot = new THREE.Matrix4();
  const ground = kit.mesh(kit.keep(new THREE.CylinderGeometry(RADIUS + 0.2, RADIUS - 0.5, 0.45, 64)), kit.paint("#7a4a12"), 0, -0.23);
  const hill = new THREE.Group();
  hill.add(ground, bars);
  root.add(hill);
  let coloured = -2;
  let before = 0;
  let grown = false;
  return (live, seconds, still) => {
    const pointed = live.pointed ?? -1;
    if (!still && pointed < 0) hill.rotation.y += Math.min(0.05, seconds - before) * 0.16; // holds still while a day is being read
    before = seconds;
    if (!grown) values.forEach((value, n) => {
      const rank = values.length - 1 - n; // values run from the smallest gain to the largest
      const [far, turn] = [RADIUS * Math.sqrt((rank + 0.5) / values.length), rank * SEED];
      const part = still ? 1 : 1 - (1 - Math.min(1, Math.max(0, seconds - far * 0.45))) ** 3;
      spot.makeScale(1, part * (value / most) * 2.4 + 0.04, 1);
      spot.setPosition(far * Math.cos(turn), 0, far * Math.sin(turn));
      bars.setMatrixAt(n, spot);
    });
    if (!grown) {
      bars.instanceMatrix.needsUpdate = true;
      bars.boundingSphere = null; // so the pointer test uses the new heights
    }
    grown = still || seconds > 2.5; // the bars then stay as they are
    if (pointed !== coloured) {
      values.forEach((value, n) => bars.setColorAt(n, n === pointed ? lit : low.clone().lerp(high, value / most)));
      bars.instanceColor!.needsUpdate = true;
      coloured = pointed;
    }
  };
};

/** The satellite photo of the chosen date on a slab of land, with the satellite passing over it. */
const slab: Build = (root, kit, live) => {
  const plate = new THREE.Group();
  const face = kit.keep(new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 1 }));
  const earth = kit.paint("#7a4a12");
  plate.add(kit.mesh(kit.keep(new THREE.BoxGeometry(3.1, 0.4, 3.1)), [earth, earth, face, earth, earth, earth], 0, -0.2));
  const craft = new THREE.Group();
  craft.add(kit.box(0.28, 0.28, 0.36, "#e8b56a"), kit.box(0.7, 0.02, 0.3, "#2c6fa3", -0.55, 0), kit.box(0.7, 0.02, 0.3, "#2c6fa3", 0.55, 0), kit.mesh(kit.keep(new THREE.ConeGeometry(0.12, 0.14, 20)), kit.paint("#ffffff"), 0, -0.2));
  const beam = new THREE.Mesh(
    kit.keep(new THREE.ConeGeometry(0.75, 2, 32, 1, true).translate(0, -1, 0)),
    kit.keep(new THREE.MeshBasicMaterial({ color: "#f0e6b0", transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide })),
  );
  craft.add(beam);
  root.add(plate, craft);
  const loader = new THREE.TextureLoader();
  let shown: string | undefined;
  return (now, seconds, still) => {
    if (now.photo && now.photo !== shown) {
      shown = now.photo;
      loader.load(now.photo, (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        face.map = kit.keep(texture);
        face.needsUpdate = true;
      });
    }
    plate.rotation.y = still ? 0.5 : 0.5 + Math.sin(seconds * 0.25) * 0.35;
    const pass = still ? 0.4 : Math.sin(seconds * 0.45);
    craft.position.set(pass * 1.7, 2.05, pass * -0.5);
    craft.rotation.y = 0.35;
  };
};

/** The menu's small world: a truck going round one big bale. */
const menu: Build = (root, kit) => {
  const world = new THREE.Group();
  const big = kit.bale(2.6);
  big.position.y = 0.52;
  const truck = kit.truck("#e8b56a");
  truck.group.scale.setScalar(0.95);
  world.add(kit.land(1.5, kit.keep(ringRoad())), big, truck.group);
  root.add(world);
  let turn = 0;
  return (live, seconds, still) => {
    turn = near(turn, (live.pointed ?? 0) * 0.55, still, 0.08); // the bale rolls as the pointer goes down the list
    big.rotation.set(turn, still ? 0.7 : 0.7 + Math.sin(seconds * 0.5) * 0.4, Math.PI / 2, "YXZ");
    const angle = still ? 0.8 : -seconds * 0.7;
    truck.group.position.set(1.045 * Math.cos(angle), 0, 1.045 * Math.sin(angle));
    truck.group.rotation.y = Math.PI / 2 - angle;
    if (!still) truck.wheels.forEach((wheel) => (wheel.rotation.z = -seconds * 6));
  };
};

const SCENES: Record<SceneName, Build> = { fields: fields(false), storm: fields(true), sky, gains, silos: silos(false), huts: silos(true), trucks, balers, days, slab, menu };

/** From best looking to fastest. A computer that cannot draw 60 pictures a second moves down a step; all scenes share the step. */
const QUALITY = [
  { pixels: 2, shadows: true },
  { pixels: 1.5, shadows: true },
  { pixels: 1.25, shadows: false },
  { pixels: 1, shadows: false },
];
let quality = 0;
let frozen = false; // even the fastest step was far too slow, so the scenes stand still
const LATE = 20; // ms: a picture due after 16.7 ms that missed its turn
const WATCHED = 24; // pictures looked at before deciding

/** Draws one scene. `shape` says when it must be built again; everything in `live` can change without that. */
export default function Stage3D({ scene: name, columns, shape, live }: { scene: SceneName; columns: number; shape: string; live: Live }) {
  const box = useRef<HTMLDivElement>(null);
  const now = useRef(live);
  const redraw = useRef<() => void>(() => {});
  now.current = live;
  useEffect(() => {
    redraw.current();
  });

  useEffect(() => {
    const holder = box.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      return; // No 3D on this computer: the words around the picture give every figure.
    }
    let still = frozen || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const size = SIZES[name];
    let used = quality;
    const pixels = () => renderer.setPixelRatio(Math.min(window.devicePixelRatio, QUALITY[quality].pixels));
    pixels();
    renderer.shadowMap.enabled = true;
    holder.append(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera();
    camera.position.set(0, 7 + size.look, 10);
    camera.lookAt(0, size.look, 0);
    const half = (size.gap * columns) / 2;
    const sun = new THREE.DirectionalLight("#fff0cf", 2.6);
    sun.position.set(-5, 8, 4);
    sun.castShadow = QUALITY[quality].shadows;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.normalBias = 0.02;
    Object.assign(sun.shadow.camera, { left: -half - 1, right: half + 1, top: 4, bottom: -4 });
    scene.add(sun);
    const root = new THREE.Group();
    scene.add(root);
    const kit = makeKit(scene);
    const paint = SCENES[name](root, kit, now.current);

    const tilt = { x: 0, y: 0 };
    const pointer = new THREE.Vector2();
    const ray = new THREE.Raycaster();
    let moved: PointerEvent | undefined;
    const move = (event: PointerEvent) => (moved = event);
    // At most once for each picture: a mouse can report many more moves than that.
    const follow = (event: PointerEvent) => {
      const area = holder.getBoundingClientRect();
      const [x, y] = [((event.clientX - area.left) / area.width) * 2 - 1, ((event.clientY - area.top) / area.height) * 2 - 1];
      pointer.set(Math.max(-1, Math.min(1, x)), Math.max(-1, Math.min(1, y)));
      const { onPoint } = now.current;
      if (!onPoint) return;
      ray.setFromCamera(new THREE.Vector2(x, -y), camera);
      const hit = Math.abs(x) <= 1 && Math.abs(y) <= 1 ? ray.intersectObjects(root.children).find((found) => found.instanceId !== undefined) : undefined;
      onPoint(hit?.instanceId ?? null);
    };
    let began = 0;
    let last = 0;
    let [spent, count, late] = [0, 0, 0];
    /** Keep the movement at 60 pictures a second by drawing less detail when more than one in eight comes late. */
    const keepUp = (time: number) => {
      const took = last ? time - last : 0;
      last = time;
      if (!took) return; // the first picture since it came into view
      spent += took;
      count++;
      if (took > LATE) late++;
      if (count < WATCHED && (spent < 600 || count < 4)) return;
      const slow = late > 2 && late > count / 8;
      if (slow && used === quality) {
        if (quality < QUALITY.length - 1) quality++;
        else if (spent / count > 50) frozen = true;
      }
      [spent, count, late] = [0, 0, 0];
      if (used === quality) return;
      used = quality;
      sun.castShadow = QUALITY[quality].shadows;
      pixels();
      fit();
    };
    const hold = () => {
      still = true;
      renderer.setAnimationLoop(null);
      frame(1);
    };
    const frame = (time: number) => {
      if (!still) keepUp(time);
      if (!still && frozen) return hold();
      if (moved) follow(moved);
      moved = undefined;
      began ||= time;
      tilt.x = near(tilt.x, pointer.x, still, 0.06);
      tilt.y = near(tilt.y, pointer.y, still, 0.06);
      if (!still) root.rotation.set(tilt.y * 0.07, tilt.x * (columns > 1 ? 0.03 : 0.14), 0);
      paint(now.current, still ? 99 : (time - began) / 1000, still);
      renderer.render(scene, camera);
    };
    const fit = () => {
      const { clientWidth: width, clientHeight: height } = holder;
      if (!width || !height) return;
      renderer.setSize(width, height);
      Object.assign(camera, { left: -half, right: half, top: (half * height) / width, bottom: (-half * height) / width, near: 0.1, far: 40 });
      camera.updateProjectionMatrix();
      if (still) frame(1);
    };
    const sized = new ResizeObserver(fit);
    sized.observe(holder);
    let again = 0;
    redraw.current = () => {
      if (!still) return;
      frame(1);
      window.clearTimeout(again); // once more for a photo that is still loading
      again = window.setTimeout(() => frame(1), 800);
    };
    // Draw only while it can be seen, to spare a phone's battery.
    const seen = new IntersectionObserver(([entry]) => {
      last = 0;
      if (!still) renderer.setAnimationLoop(entry.isIntersecting ? frame : null);
    });
    // The first picture is slow, so it is prepared and drawn now, before anyone scrolls to it.
    let gone = false;
    renderer
      .compileAsync(scene, camera)
      .catch(() => {})
      .then(() => {
        if (gone) return;
        paint(now.current, still ? 99 : 0, still);
        renderer.render(scene, camera);
        seen.observe(holder);
      });
    window.addEventListener("pointermove", move);
    return () => {
      gone = true;
      window.removeEventListener("pointermove", move);
      window.clearTimeout(again);
      seen.disconnect();
      sized.disconnect();
      redraw.current = () => {};
      renderer.setAnimationLoop(null);
      kit.free();
      renderer.dispose();
      renderer.forceContextLoss(); // browsers allow only a few 3D pictures at once
      renderer.domElement.remove();
    };
  }, [name, columns, shape]);

  return <div ref={box} className="stage" aria-hidden="true" />;
}
