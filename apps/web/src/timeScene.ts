import * as T from "three";
import { stamp, type TimeModel } from "./timeModel";
type Node = TimeModel["nodes"][number];
const up = new T.Vector3(0, 1, 0);
const smooth = (x: number) => x * x * (3 - 2 * x);
export function mountTime(
  canvas: HTMLCanvasElement,
  data: TimeModel,
  scale: number[],
  light: boolean,
  select: (node: Node) => void,
) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 100000);
  const sun = new T.DirectionalLight(0xfffaff, 2.4),
    rim = new T.DirectionalLight(0x81dfff, 3);
  sun.position.set(-5, 8, 4);
  rim.position.set(3, 5, -4);
  scene.add(sun, rim, new T.HemisphereLight(0xf1ffff, 0x697594, 1.9));
  const bg = light ? "#f4f7f9" : "#101b2c",
    fg = light ? "#132338" : "#eff8ff",
    mint = light ? "#07856e" : "#55e4ca";
  const box = new T.BoxGeometry(),
    cylinder = new T.CylinderGeometry(1, 1, 1, 28),
    cone = new T.ConeGeometry(1, 1, 24),
    ball = new T.SphereGeometry(1, 24, 16),
    plane = new T.PlaneGeometry();
  const resources = new Set<{ dispose(): void }>([
    box,
    cylinder,
    cone,
    ball,
    plane,
    renderer,
  ]);
  function own<R extends { dispose(): void }>(r: R) {
    resources.add(r);
    return r;
  }
  const materials = new Map<string, T.Material>();
  function ink(color: string, lit = false, opacity = 1) {
    const key = [color, lit, opacity].join();
    let m = materials.get(key);
    if (!m) {
      const opts = {
        color,
        opacity,
        transparent: opacity < 1,
        depthWrite: opacity === 1,
        side: T.DoubleSide,
      };
      m = own(
        lit
          ? new T.MeshStandardMaterial({
              ...opts,
              roughness: 0.36,
              metalness: 0.22,
            })
          : new T.MeshBasicMaterial(opts),
      );
      materials.set(key, m);
    }
    return m;
  }
  function add(
    parent: T.Object3D,
    geometry: T.BufferGeometry,
    material: T.Material,
    x = 1,
    y = 1,
    z = 1,
    height = 0,
  ) {
    const o = new T.Mesh(geometry, material);
    parent.add(o);
    o.scale.set(x, y, z);
    o.position.y = height;
    return o;
  }
  function print(
    parent: T.Object3D,
    title: string,
    sub: string,
    col: string,
    badge = false,
  ) {
    const el = document.createElement("canvas");
    const resolution =
      data.nodes.length > 300 ? 0.25 : data.nodes.length > 80 ? 0.5 : 1;
    el.width = 512 * resolution;
    el.height = (badge ? 384 : 144) * resolution;
    const c = el.getContext("2d")!;
    c.scale(resolution, resolution);
    c.translate(256, 0);
    c.textAlign = "center";
    c.lineWidth = 6;
    c.strokeStyle = col;
    c.fillStyle = bg;
    if (badge) {
      c.beginPath();
      c.arc(0, 112, 89, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = col;
      c.font = "600 64px system-ui";
      c.lineWidth = 8;
      c.lineCap = "round";
      if (sub === "customer" || sub === "person" || sub === "user") {
        c.beginPath();
        c.arc(0, 84, 24, 0, Math.PI * 2);
        c.stroke();
        c.beginPath();
        c.arc(0, 158, 40, Math.PI, Math.PI * 2);
        c.stroke();
      } else if (sub === "payment") {
        for (const offset of [-19, 19]) {
          c.beginPath();
          c.arc(offset, 112 - offset, 32, 0, 2 * Math.PI);
          c.fillStyle = bg;
          c.fill();
          c.stroke();
          c.beginPath();
          c.moveTo(offset, 101 - offset);
          c.lineTo(offset, 123 - offset);
          c.stroke();
        }
      } else c.fillText(sub.slice(0, 1).toUpperCase(), 0, 134, 144);
    } else {
      c.fillRect(-256, 0, 512, 144);
      c.strokeRect(-253, 3, 506, 138);
    }
    c.font = "600 42px system-ui";
    c.fillStyle = fg;
    c.lineWidth = 14;
    c.strokeStyle = bg;
    c.strokeText(title.slice(0, 42), 0, badge ? 270 : 62, 484);
    c.fillText(title.slice(0, 42), 0, badge ? 270 : 62, 484);
    if (!badge) {
      c.font = "500 33px system-ui";
      c.fillStyle = col;
      c.fillText(sub.slice(0, 40), 0, 112, 480);
    }
    const tex = own(new T.CanvasTexture(el));
    tex.colorSpace = T.SRGBColorSpace;
    const m = own(
      new T.MeshBasicMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.1,
        side: T.DoubleSide,
      }),
    );
    const face = add(parent, plane, m, 202, badge ? 151 : 57);
    face.renderOrder = 5;
    m.depthTest = false;
    return face;
  }
  const extent = new T.Box3();
  for (const n of data.nodes) extent.expandByPoint(new T.Vector3(n.x, 0, n.y));
  const center = extent.getCenter(new T.Vector3()),
    size = extent.getSize(new T.Vector3());
  const width = size.x + 240,
    length = size.z + 210;
  const offsets = new Map<Node, T.Vector3>();
  const position = (n: Node, y: number) => {
    const p = new T.Vector3(n.x - center.x, y, n.y - center.z);
    const offset = offsets.get(n);
    return offset ? p.add(offset) : p;
  };
  const index = new Map(data.dates.map((t, i) => [t, scale[i]!]));
  let yaw = 0.32,
    pitch = 0.32,
    zoom = 1,
    dx = 0,
    dy = 0,
    spread = 1,
    cursor = 1,
    progress = 0,
    frame = 0,
    last = 0,
    selected = "",
    pastOnly = false;
  const picks = new Map<T.Object3D, Node>();
  const entries = data.nodes.map((n) => {
    const root = new T.Group(),
      solid = new T.Group();
    scene.add(root);
    root.add(solid);
    const pay = n.type === "payment",
      device = n.type === "device",
      color = pay ? "#ffbd50" : device ? "#b193ff" : n.color;
    const metal = ink(color, true);
    const badge = print(
      root,
      n.title,
      n.type.toLowerCase(),
      light ? (pay ? "#965300" : device ? "#7955af" : "#126399") : color,
      true,
    );
    add(solid, cylinder, ink("#324969", true), 39, 9, 39);
    add(solid, cylinder, ink(color), 39, 2, 39, 5);
    if (pay) {
      for (let i = 0; i < 4; i++) {
        add(solid, cylinder, metal, 25, 7, 25, 11 + 9 * i);
        add(solid, cylinder, ink("#ffe29c"), 25, 1, 25, 15 + 9 * i);
      }
    } else if (device) {
      add(solid, box, metal, 62, 4, 36, 9);
      add(solid, box, metal, 60, 37, 5, 28).position.z = -12;
      add(solid, box, ink(bg), 53, 30, 1, 28).position.z = -9;
    } else if (["customer", "user", "person"].includes(n.type.toLowerCase())) {
      add(solid, ball, metal, 26, 15, 17, 20);
      add(solid, ball, metal, 16, 16, 16, 51);
    } else {
      add(solid, box, metal, 40, 40, 40, 28).rotation.y = 0.6;
    }
    const label = print(
      solid,
      n.title,
      n.time === undefined ? n.subtitle : stamp(n.time).slice(5, 16) + " UTC",
      light ? "#145987" : color,
    );
    const rail = add(scene, cylinder, ink("#74afff", false, 0.48));
    const ring = add(root, new T.TorusGeometry(1, 0.024, 8, 48), ink(mint));
    own(ring.geometry);
    ring.rotation.x = Math.PI / 2;
    picks.set(root, n);
    return { n, root, solid, badge, rail, label, ring };
  });
  const links = data.links.map((link) => {
    const material = ink(link.dashed ? "#b598fc" : mint, false, 0.88);
    const line = add(scene, cylinder, material),
      tip = add(scene, cone, material);
    const dashes = link.dashed
      ? Array.from({ length: 14 }, () => add(scene, cylinder, material))
      : [];
    return { link, line, tip, dashes };
  });
  const floorIds = scale.length <= 5 ? scale : [0, 1];
  const floors = [...floorIds, -1].map((f) => {
    const floor = new T.Group();
    scene.add(floor);
    const col = f < 0 ? mint : "#83baff";
    add(
      floor,
      plane,
      ink(col, false, f < 0 ? 0.075 : 0.03),
      width,
      length,
    ).rotation.x = -Math.PI / 2;
    for (let i = 0; i <= 12; i++) {
      const edge = i === 0 || i === 12,
        m = ink(col, false, edge ? 0.56 : 0.13);
      add(floor, box, m, width, 1, edge ? 2 : 1).position.z =
        length * (i / 12 - 0.5);
      add(floor, box, m, edge ? 2 : 1, 1, length).position.x =
        width * (i / 12 - 0.5);
    }
    const time = f < 0 ? undefined : data.dates[scale.indexOf(f)];
    const tag =
      time === undefined
        ? undefined
        : print(
            floor,
            stamp(time).slice(11, 16),
            stamp(time).slice(0, 10),
            light ? "#145987" : col,
          );
    if (tag) {
      tag.scale.set(115, 38, 1);
      tag.position.set(-width * 0.47, 0, length * 0.4);
    }
    return { floor, f, tag };
  });
  function paint() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const k = smooth(progress),
      height = k * 400 * spread;
    const y = (f: number) => (f - 0.5) * height;
    const at = (t: number | undefined) =>
      y(t === undefined ? cursor : index.get(t)!);
    const a = yaw * k + 0.18 * Math.sin(Math.PI * k),
      b = Math.PI / 2 - 0.00001 + (pitch - Math.PI / 2 + 0.00001) * k;
    const eye = new T.Vector3(
      Math.sin(a) * Math.cos(b),
      Math.sin(b),
      Math.cos(a) * Math.cos(b),
    );
    camera.position.copy(eye).multiplyScalar(40000);
    camera.lookAt(0, 0, 0);
    const bounds = new T.Box3();
    for (const x of [-width / 2, width / 2])
      for (const z of [-length / 2, length / 2])
        for (const v of [-height / 2 - 50 * k, height / 2 + 60 * k])
          bounds.expandByPoint(
            new T.Vector3(x, v, z).applyQuaternion(
              camera.quaternion.clone().invert(),
            ),
          );
    const span = bounds.getSize(new T.Vector3()),
      unit = (Math.max(span.x / w, span.y / h) * 1.12) / zoom;
    camera.left = (-w / 2 - dx) * unit;
    camera.right = (w / 2 - dx) * unit;
    camera.top = (h / 2 + dy) * unit;
    camera.bottom = (-h / 2 + dy) * unit;
    camera.updateProjectionMatrix();
    for (const { n, root, badge, solid, rail, label, ring } of entries) {
      root.visible =
        !pastOnly || n.time === undefined || at(n.time) <= y(cursor);
      root.position.copy(position(n, at(n.time)));
      badge.visible = k < 0.55;
      badge.quaternion.copy(camera.quaternion);
      badge.scale
        .set(202, 151, 1)
        .multiplyScalar(1 - smooth(Math.min(1, k / 0.55)));
      badge.position.set(0, 18, 30 * (1 - k));
      solid.visible = k > 0.14;
      solid.scale.setScalar(smooth(Math.max(0, (k - 0.14) / 0.86)));
      label.quaternion.copy(camera.quaternion);
      label.rotateY(-0.14 * k);
      label.position.set(0, -38, 55).applyQuaternion(camera.quaternion);
      rail.visible = n.time === undefined && height > 0;
      rail.position.copy(position(n, 0));
      rail.scale.set(2, height, 2);
      ring.visible =
        n.id === selected ||
        (k > 0 && k < 1) ||
        (n.time !== undefined && index.get(n.time) === cursor);
      ring.scale.setScalar(48 + 48 * Math.sin(k * Math.PI));
    }
    for (const { link, line, tip, dashes } of links) {
      const { a, b, time } = link;
      const start = position(a, at(a.time ?? time)),
        finish = position(b, at(b.time ?? time)),
        delta = finish.clone().sub(start),
        d = delta.length();
      line.visible =
        d > 0 &&
        (!pastOnly ||
          [a.time, b.time, time].every(
            (t) => t === undefined || at(t) <= y(cursor),
          ));
      tip.visible = line.visible && link.directed;
      line.position.copy(start).lerp(finish, 0.5);
      line.scale.set(2.6, d, 2.6);
      line.quaternion.setFromUnitVectors(up, delta.normalize());
      tip.position.copy(start).lerp(finish, 0.59);
      tip.scale.set(10, 26, 10);
      tip.quaternion.copy(line.quaternion);
      dashes.forEach((dash, i) => {
        dash.visible = line.visible;
        dash.quaternion.copy(line.quaternion);
        dash.position.copy(start).lerp(finish, (i + 0.5) / dashes.length);
        dash.scale.set(2, d / (1.65 * dashes.length), 2);
      });
      if (dashes.length) line.visible = false;
    }
    for (const { floor, f, tag } of floors) {
      tag?.quaternion.copy(camera.quaternion);
      floor.visible = k > 0.06 && (f < 0 || Math.abs(cursor - f) > 0.06);
      floor.position.y = y(f < 0 ? cursor : f) - 53 * k;
      floor.scale.setScalar(smooth(Math.min(1, k * 1.6)));
    }
    renderer.render(scene, camera);
  }
  function tick(ms: number) {
    const target = cursor < 1 ? 1 : 0;
    const step = Math.max(0, Math.min(65, ms - last)) / 1150;
    last = ms;
    progress = matchMedia("(prefers-reduced-motion: reduce)").matches
      ? target
      : Math.max(0, Math.min(1, progress + (target ? step : -step)));
    paint();
    frame = progress === target ? 0 : requestAnimationFrame(tick);
    canvas.dataset.view = frame ? "transition" : target ? "history" : "latest";
  }
  function update() {
    if (!frame) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }
  const observer = new ResizeObserver(() => {
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    update();
  });
  observer.observe(canvas);
  function hitNode(e: PointerEvent) {
    const rect = canvas.getBoundingClientRect(),
      ray = new T.Raycaster();
    ray.setFromCamera(
      new T.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        1 - ((e.clientY - rect.top) / rect.height) * 2,
      ),
      camera,
    );
    for (const hit of ray.intersectObjects([...picks.keys()])) {
      let o: T.Object3D | null = hit.object;
      while (o && o.visible) {
        const n = picks.get(o);
        if (n && hit.object.visible) {
          return n;
        }
        o = o.parent;
      }
    }
  }

  let held: Node | undefined;
  let drag: PointerEvent | undefined,
    moved = false;
  canvas.onpointerdown = (e) => {
    drag = e;
    held = e.shiftKey ? undefined : hitNode(e);
    moved = false;
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (!drag) return;
    const x = e.clientX - drag.clientX,
      y = e.clientY - drag.clientY;
    if (!moved && Math.hypot(x, y) < 4) return;
    moved = true;
    drag = e;
    if (held) {
      const unit = (camera.right - camera.left) / canvas.clientWidth;
      const across = new T.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      const along = new T.Vector3().crossVectors(across, up);
      const displacement = offsets.get(held) ?? new T.Vector3();
      displacement
        .addScaledVector(across, x * unit)
        .addScaledVector(
          along,
          ((y * unit) / Math.max(0.25, Math.abs(camera.position.y / 40000))) *
            Math.sign(camera.position.y || 1),
        );
      offsets.set(held, displacement);
    } else if (cursor === 1 || e.shiftKey) {
      dx += x;
      dy += y;
    } else {
      yaw -= x * 0.007;
      pitch = Math.max(-1.5, Math.min(1.5, pitch + y * 0.007));
    }
    update();
  };
  canvas.onpointercancel = () => {
    drag = undefined;
  };
  canvas.onpointerup = () => {
    if (!drag) return;
    drag = undefined;
    if (moved) return;
    if (held) {
      selected = held.id;
      select(held);
      update();
    }
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    zoom = Math.max(0.15, Math.min(12, zoom * Math.exp(-e.deltaY * 0.001)));
    update();
  };
  return {
    clearSelection() {
      selected = "";
      update();
    },
    seek(f: number, s: number, only: boolean) {
      cursor = f;
      spread = s;
      pastOnly = only;
      update();
    },
    reset() {
      offsets.clear();
      dx = dy = 0;
      zoom = 1;
      pitch = 0.32;
      yaw = 0.32;
      selected = "";
      update();
    },
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.onwheel =
        canvas.onpointerup =
        canvas.onpointerdown =
        canvas.onpointermove =
        canvas.onpointercancel =
          null;
      for (const r of resources) r.dispose();
    },
  };
}
