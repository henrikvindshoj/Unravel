export function member(key: string) {
  return /^[A-Za-z_$][\w$]*$/.test(key)
    ? "." + key
    : "[" + JSON.stringify(key) + "]";
}

export function reservedKey(key: string) {
  return key === "__proto__" || key === "prototype" || key === "constructor";
}

export function validSegment(key: string) {
  return /^[\w-]+$/.test(key) && !reservedKey(key);
}

/** Return the original value, preserving null and scalar types. Never invoke accessors. */
export function resolvePath(record: unknown, path: string): unknown {
  let value = record;
  for (const part of path.split(".")) {
    if (!validSegment(part) || value === null || typeof value !== "object")
      return undefined;
    const property = Object.getOwnPropertyDescriptor(value, part);
    if (!property?.enumerable || !Object.hasOwn(property, "value"))
      return undefined;
    value = property.value;
  }
  return value;
}
