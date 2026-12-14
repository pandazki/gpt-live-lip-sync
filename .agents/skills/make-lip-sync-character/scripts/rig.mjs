// Retain the original positional arguments. Motion is opt-in for new art.
export function makeRig(name, x, y, width, args = []) {
  const rig = {
    name,
    mouth: { x: Number(x), y: Number(y), width: Number(width) },
  };
  const seen = new Set();
  let lockY;
  for (let i = 0; i < args.length;) {
    const flag = args[i++];
    if (seen.has(flag)) throw Error("Duplicate option " + flag);
    seen.add(flag);
    const read = () => {
      if (!args[i]?.trim() || args[i].startsWith("--"))
        throw Error("Missing value for " + flag);
      return args[i++];
    };
    const pixel = () => {
      const n = Number(read());
      if (!Number.isFinite(n))
        throw Error("Use numeric pixel coordinates for " + flag);
      return n;
    };
    if (flag === "--profile") {
      rig.mouth.profile = read();
    } else if (flag === "--head") {
      rig.head = { pivotX: pixel(), pivotY: pixel(), depth: pixel() };
    } else if (flag === "--lock-y") {
      lockY = pixel();
    } else throw Error("Unknown option " + flag);
  }
  if (lockY !== undefined) {
    if (!rig.head) throw Error("--lock-y requires --head");
    rig.head.lockY = lockY;
  }
  return rig;
}
