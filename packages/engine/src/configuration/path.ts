export function member(key: string) {
  return /^[A-Za-z_$][\w$]*$/.test(key)
    ? "." + key
    : "[" + JSON.stringify(key) + "]";
}
