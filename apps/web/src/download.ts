export function downloadName(name: string, extension: "unravel" | "png") {
  const base = name
    .trim()
    .replace(/\.(?:unravel|png)$/i, "")
    .replace(/[^\p{L}\p{N}._ -]+/gu, "-")
    .replace(/^\.+/, "")
    .slice(0, 60);
  return (base || "Workspace") + "." + extension;
}
